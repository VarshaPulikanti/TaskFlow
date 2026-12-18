import { artifactPath } from "./artifacts.js";
import express from "express";
import { Queue } from "bullmq";
import { randomUUID, randomBytes } from "node:crypto";
import cron from "cron-parser";
import { connection, db, upgrade } from "./config.js";
import { jobView } from "./job-view.js";
import { validate } from "./validate.js";
import { hash, verify, token, decode } from "./auth.js";
await upgrade();
const queue = new Queue("taskflow", { connection });
const secret = process.env.JWT_SECRET || randomBytes(32).toString("hex");
const app = express();
app.use(express.json({ limit: "3mb" }));
app.use(express.static("public"));
app.use("/vendor/react", express.static("node_modules/react/umd"));
app.use("/vendor/react-dom", express.static("node_modules/react-dom/umd"));
const route = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
const bad = (res, message, code = 400) =>
  res.status(code).json({ error: message });
for (const mode of ["register", "login"])
  app.post(
    "/api/auth/" + mode,
    route(async (req, res) => {
      const email = String(req.body.email || "")
          .trim()
          .toLowerCase(),
        password = req.body.password;
      if (
        !/^\S+@\S+\.\S+$/.test(email) ||
        typeof password !== "string" ||
        password.length < 8 ||
        password.length > 128
      )
        return bad(res, "Valid email and password (8–128 characters) required");
      let user;
      if (mode === "register") {
        user = { id: randomUUID() };
        const r = await db.query(
          "INSERT INTO users VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id",
          [user.id, email, hash(password)],
        );
        if (!r.rowCount) return bad(res, "Email already registered", 409);
      } else {
        user = (await db.query("SELECT * FROM users WHERE email=$1", [email]))
          .rows[0];
        if (!user || !verify(password, user.password))
          return bad(res, "Invalid credentials", 401);
      }
      res.json({ token: token(user.id, secret) });
    }),
  );
app.use("/api", (req, res, next) => {
  req.owner = decode(
    (req.headers.authorization || "").replace(/^Bearer /, ""),
    secret,
  );
  if (!req.owner) return bad(res, "Login required", 401);
  next();
});
async function insert(client, id, owner, spec) {
  await client.query(
    "INSERT INTO jobs(id,type,payload,priority,owner,options,dispatched) VALUES($1,$2,$3,$4,$5,$6,false) ON CONFLICT(id) DO NOTHING",
    [
      id,
      spec.type,
      JSON.stringify(spec.payload),
      spec.priority,
      owner,
      JSON.stringify(spec),
    ],
  );
}
let busy = false;
async function dispatch() {
  if (busy) return;
  busy = true;
  try {
    const { rows } = await db.query(
      "SELECT * FROM jobs WHERE dispatched=false AND cancelled=false LIMIT 100",
    );
    for (const r of rows) {
      const s = r.options;
      await queue.add(r.type, r.payload, {
        jobId: r.id,
        priority: r.priority,
        delay: Math.max(
          0,
          s.delay - (Date.now() - new Date(r.created_at).getTime()),
        ),
        attempts: s.retries + 1,
        backoff: { type: "exponential", delay: 2000 },
      });
      await db.query("UPDATE jobs SET dispatched=true WHERE id=$1", [r.id]);
    }
  } finally {
    busy = false;
  }
}
async function tick() {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const { rows } = await c.query(
      "SELECT * FROM schedules WHERE next_at<=now() FOR UPDATE SKIP LOCKED LIMIT 50",
    );
    for (const s of rows) {
      await insert(
        c,
        s.id + "-" + new Date(s.next_at).getTime(),
        s.owner,
        s.spec,
      );
      const next = cron
        .parseExpression(s.cron, { currentDate: new Date(), tz: "UTC" })
        .next()
        .toDate();
      await c.query("UPDATE schedules SET next_at=$2 WHERE id=$1", [
        s.id,
        next,
      ]);
    }
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
  await dispatch();
}
setInterval(() => tick().catch(console.error), 1000);
app.post(
  "/api/jobs",
  route(async (req, res) => {
    let spec;
    try {
      spec = validate(req.body);
    } catch (e) {
      return bad(res, e.message);
    }
    const id = randomUUID();
    await insert(db, id, req.owner, spec);
    res.status(202).json({ id });
    dispatch().catch(console.error);
  }),
);
async function views(owner) {
  const { rows } = await db.query(
    "SELECT * FROM jobs WHERE owner=$1 ORDER BY created_at DESC LIMIT 100",
    [owner],
  );
  return Promise.all(
    rows.map(async (r) =>
      r.cancelled
        ? { ...r, status: "cancelled" }
        : jobView(r, await queue.getJob(r.id)),
    ),
  );
}
app.get(
  "/api/jobs",
  route(async (req, res) => res.json(await views(req.owner))),
);
async function owned(req) {
  return (
    await db.query("SELECT * FROM jobs WHERE id=$1 AND owner=$2", [
      req.params.id,
      req.owner,
    ])
  ).rows[0];
}
app.get(
  "/api/jobs/:id/download",
  route(async (req, res) => {
    const r = await owned(req);
    if (!r || !["invoice", "csv", "image"].includes(r.type))
      return bad(res, "Not found", 404);
    const job = await queue.getJob(r.id);
    if (!job || (await job.getState()) !== "completed")
      return bad(res, "Artifact not ready", 409);
    res.download(artifactPath(r.id, r.type), (error) => {
      if (error && !res.headersSent) bad(res, "Artifact unavailable", 404);
    });
  }),
);
app.get(
  "/api/jobs/:id/history",
  route(async (req, res) => {
    if (!(await owned(req))) return bad(res, "Not found", 404);
    res.json(
      (
        await db.query("SELECT * FROM attempts WHERE job_id=$1 ORDER BY id", [
          req.params.id,
        ])
      ).rows,
    );
  }),
);
app.post(
  "/api/jobs/:id/retry",
  route(async (req, res) => {
    const r = await owned(req);
    if (!r) return bad(res, "Not found", 404);
    const j = await queue.getJob(r.id);
    if (!j || (await j.getState()) !== "failed")
      return bad(res, "Only failed jobs can be retried", 409);
    await j.retry();
    res.json({ ok: true });
  }),
);
app.post(
  "/api/jobs/:id/cancel",
  route(async (req, res) => {
    const r = await owned(req);
    if (!r) return bad(res, "Not found", 404);
    if (!r.dispatched) return bad(res, "Wait until job is dispatched", 409);
    const j = await queue.getJob(r.id);
    if (
      !j ||
      !["waiting", "prioritized", "delayed", "paused"].includes(
        await j.getState(),
      )
    )
      return bad(res, "Only queued jobs can be cancelled", 409);
    await j.remove();
    await db.query("UPDATE jobs SET cancelled=true WHERE id=$1", [r.id]);
    res.json({ ok: true });
  }),
);
app.get(
  "/api/stats",
  route(async (req, res) => {
    const jobs = await views(req.owner);
    const stats = {};
    for (const j of jobs) stats[j.status] = (stats[j.status] || 0) + 1;
    res.json(stats);
  }),
);
app.get(
  "/api/workers",
  route(async (req, res) =>
    res.json(
      (
        await db.query(
          "SELECT *,heartbeat>now()-interval '15 seconds' AS online FROM workers ORDER BY heartbeat DESC LIMIT 50",
        )
      ).rows,
    ),
  ),
);
app.get(
  "/api/schedules",
  route(async (req, res) =>
    res.json(
      (
        await db.query(
          "SELECT * FROM schedules WHERE owner=$1 ORDER BY next_at",
          [req.owner],
        )
      ).rows,
    ),
  ),
);
app.post(
  "/api/schedules",
  route(async (req, res) => {
    let spec, next;
    try {
      spec = validate(req.body);
      next = cron.parseExpression(req.body.cron, { tz: "UTC" }).next().toDate();
    } catch (e) {
      return bad(res, e.message);
    }
    const id = randomUUID();
    await db.query("INSERT INTO schedules VALUES($1,$2,$3,$4,$5)", [
      id,
      req.owner,
      req.body.cron,
      JSON.stringify(spec),
      next,
    ]);
    res.status(201).json({ id });
  }),
);
app.delete(
  "/api/schedules/:id",
  route(async (req, res) => {
    await db.query("DELETE FROM schedules WHERE id=$1 AND owner=$2", [
      req.params.id,
      req.owner,
    ]);
    res.json({ ok: true });
  }),
);
app.use((err, req, res, next) => {
  console.error(err);
  bad(res, "Request failed", 500);
});
app.listen(process.env.PORT || 3000);
