import { generateArtifact } from "./artifacts.js";
import { Worker } from "bullmq";
import { connection, db, upgrade } from "./config.js";
import { execute } from "./validate.js";
import { recordStart } from "./history.js";
import { workerSettings } from "./settings.js";

const { concurrency, duration } = workerSettings(process.env);
// Schema initialization is handled by upgrade().
await upgrade();
const workerId = process.env.HOSTNAME || String(process.pid);
const beat = () =>
  db.query(
    "INSERT INTO workers VALUES($1,now(),$2) ON CONFLICT(id) DO UPDATE SET heartbeat=now(),concurrency=EXCLUDED.concurrency",
    [workerId, concurrency],
  );
await beat();
const heartbeat = setInterval(() => beat().catch(console.error), 5000);
const log = (job, status, detail) =>
  db.query(
    "INSERT INTO attempts(job_id,attempt,status,detail) VALUES($1,$2,$3,$4)",
    [job.id, job.attemptsMade + 1, status, detail],
  );

const worker = new Worker(
  "taskflow",
  async (job) => {
    await recordStart(db, job);
    try {
      if (job.name === "flaky")
        await new Promise((resolve) => setTimeout(resolve, duration));
      const result = ["invoice", "csv", "image"].includes(job.name)
        ? await generateArtifact(job.name, job.data, job.id)
        : execute(job.name, job.data, job.attemptsMade + 1);
      await log(job, "completed", JSON.stringify(result));
      return result;
    } catch (error) {
      await log(job, "failed", error.message);
      throw error;
    }
  },
  { connection, concurrency },
);
worker.on("error", console.error);
worker.on("stalled", (id) => console.warn("Stalled job", id));
let closing = false;
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    clearInterval(heartbeat);
    try {
      await worker.close();
      await db.end();
      await connection.quit();
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
  });
}
