import { test } from "node:test";
import assert from "node:assert/strict";
import { jobView } from "../src/job-view.js";
import { recordStart } from "../src/history.js";
import { workerSettings } from "../src/settings.js";
const job = (state) => ({
  getState: async () => state,
  attemptsMade: 2,
  failedReason: "old error",
  returnvalue: { sum: 6 },
});
test("completed job hides stale error", async () => {
  const v = await jobView({}, job("completed"));
  assert.equal(v.error, null);
  assert.deepEqual(v.result, { sum: 6 });
});
test("failed job retains error", async () => {
  const v = await jobView({}, job("failed"));
  assert.equal(v.error, "old error");
  assert.equal(v.result, null);
});
test("missing job", async () =>
  assert.equal((await jobView({}, null)).status, "not-enqueued"));
test("worker settings defaults and validation", () => {
  assert.deepEqual(workerSettings({}), { concurrency: 3, duration: 1500 });
  assert.throws(() => workerSettings({ WORKER_CONCURRENCY: "0" }));
  assert.equal(workerSettings({ TASK_DURATION_MS: "20000" }).duration, 20000);
});
function mock(rows, fail = false) {
  const calls = [];
  let released = false;
  return {
    calls,
    get released() {
      return released;
    },
    connect: async () => ({
      query: async (sql, args) => {
        calls.push([sql, args]);
        if (fail && sql.startsWith("INSERT")) throw Error("db error");
        return { rows };
      },
      release: () => {
        released = true;
      },
    }),
  };
}
test("restart records interrupted before running", async () => {
  const db = mock([{ attempt: 1, status: "running" }]);
  await recordStart(db, { id: "x", attemptsMade: 0 });
  assert.deepEqual(
    db.calls.filter((c) => c[0].startsWith("INSERT")).map((c) => c[1][2]),
    ["interrupted", "running"],
  );
  assert.equal(db.calls.at(-1)[0], "COMMIT");
  assert.ok(db.released);
});
test("normal retry does not mark interruption", async () => {
  const db = mock([{ attempt: 1, status: "failed" }]);
  await recordStart(db, { id: "x", attemptsMade: 1 });
  assert.deepEqual(
    db.calls
      .filter((c) => c[0].startsWith("INSERT"))
      .map((c) => c[1].slice(1, 3)),
    [[2, "running"]],
  );
});
test("history failure rolls back and releases connection", async () => {
  const db = mock([], true);
  await assert.rejects(recordStart(db, { id: "x", attemptsMade: 0 }));
  assert.equal(db.calls.at(-1)[0], "ROLLBACK");
  assert.ok(db.released);
});
