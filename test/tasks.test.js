import { test } from "node:test";
import assert from "node:assert/strict";
import { validate, execute } from "../src/validate.js";
test("report", () =>
  assert.deepEqual(execute("report", { values: [1, 2, 3] }, 1), {
    count: 3,
    sum: 6,
  }));
test("uppercase", () =>
  assert.deepEqual(execute("uppercase", { text: "abc" }, 1), { text: "ABC" }));
test("temporary failure", () => {
  assert.throws(() => execute("flaky", {}, 1));
  assert.equal(execute("flaky", {}, 2).message, "Recovered successfully");
});
test("validation", () => {
  assert.throws(() => validate({ type: "unknown" }));
  assert.throws(() => validate({ type: "report", payload: { values: ["x"] } }));
  assert.throws(() => validate({ type: "flaky", priority: 0 }));
  assert.equal(validate({ type: "flaky" }).retries, 3);
});
