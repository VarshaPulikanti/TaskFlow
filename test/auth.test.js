import test from "node:test";
import assert from "node:assert/strict";
import { hash, verify, token, decode } from "../src/auth.js";
test("password hashes verify only correct password", () => {
  const h = hash("password123");
  assert(verify("password123", h));
  assert(!verify("wrong", h));
  assert.notEqual(h, hash("password123"));
});
test("signed token rejects tampering and wrong secret", () => {
  const t = token("user", "secret");
  assert.equal(decode(t, "secret"), "user");
  assert.equal(decode(t + "x", "secret"), null);
  assert.equal(decode(t, "other"), null);
});
