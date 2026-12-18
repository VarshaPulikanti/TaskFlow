import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validate } from "../src/validate.js";
import { generateArtifact, artifactPath } from "../src/artifacts.js";
test("artifact validation", () => {
  assert.throws(() => validate({ type: "invoice", payload: {} }));
  assert.throws(() =>
    validate({
      type: "image",
      payload: { base64: "!", width: 100, height: 100 },
    }),
  );
  assert.throws(() => artifactPath("../escape", "csv"));
  assert.equal(
    validate({
      type: "csv",
      payload: {
        rows: [{ product: "Book", quantity: 2, unitPriceCents: 15000 }],
      },
    }).type,
    "csv",
  );
});
test("CSV generation and repeat-safe output", async () => {
  const dir = await mkdtemp(join(tmpdir(), "taskflow-"));
  process.env.ARTIFACT_DIR = dir;
  try {
    const payload = {
      rows: [{ product: "=1+1", quantity: 2, unitPriceCents: 15000 }],
    };
    await generateArtifact("csv", payload, "job-1");
    const first = await readFile(artifactPath("job-1", "csv"), "utf8");
    assert.match(first, /"'=1\+1","2","150.00","300.00"/);
    await generateArtifact("csv", payload, "job-1");
    assert.equal(await readFile(artifactPath("job-1", "csv"), "utf8"), first);
  } finally {
    delete process.env.ARTIFACT_DIR;
    await rm(dir, { recursive: true, force: true });
  }
});
