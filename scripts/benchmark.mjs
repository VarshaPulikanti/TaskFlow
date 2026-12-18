const base = process.env.BASE_URL || "http://localhost:3000";
let token;
async function call(path, method = "GET", body) {
  const r = await fetch(base + "/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw Error(await r.text());
  return r.json();
}
token = (
  await call("auth/register", "POST", {
    email: `bench-${Date.now()}@example.com`,
    password: "test-password-123",
  })
).token;
const start = Date.now();
const jobs = await Promise.all(
  Array.from({ length: 30 }, () =>
    call("jobs", "POST", {
      type: "csv",
      payload: {
        rows: Array.from({ length: 500 }, (_, i) => ({
          product: "Product " + i,
          quantity: 2,
          unitPriceCents: 15000,
        })),
      },
    }),
  ),
);
const ids = new Set(jobs.map((j) => j.id));
for (let i = 0; i < 120; i++) {
  const done = (await call("jobs")).filter(
    (j) => ids.has(j.id) && j.status === "completed",
  );
  if (done.length === ids.size) {
    const seconds = (Date.now() - start) / 1000;
    console.log({
      jobs: done.length,
      seconds,
      jobsPerSecond: done.length / seconds,
    });
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 500));
}
throw Error("Benchmark timed out");
