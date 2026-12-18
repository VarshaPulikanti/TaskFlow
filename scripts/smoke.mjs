import assert from "node:assert/strict";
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
  assert(r.ok, await r.clone().text());
  return r.json();
}
token = (
  await call("auth/register", "POST", {
    email: `smoke-${Date.now()}@example.com`,
    password: "test-password-123",
  })
).token;
const { id } = await call("jobs", "POST", {
  type: "csv",
  payload: { rows: [{ product: "Book", quantity: 2, unitPriceCents: 15000 }] },
});
for (let i = 0; i < 60; i++) {
  const j = (await call("jobs")).find((j) => j.id === id);
  if (j?.status === "completed") {
    assert.equal(j.result.artifact, true);
    const download = await fetch(base + "/api/jobs/" + id + "/download", {
      headers: { Authorization: "Bearer " + token },
    });
    assert(download.ok);
    assert.match(await download.text(), /300.00/);
    console.log("Integration smoke passed");
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 1000));
}
throw Error("Job did not complete");
