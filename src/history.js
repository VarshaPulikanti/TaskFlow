// Close an unmatched start before recording a new execution. A transaction
// serializes history writes for the same job; BullMQ still owns queue state.
export async function recordStart(db, job) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM jobs WHERE id=$1 FOR UPDATE", [job.id]);
    const { rows } = await client.query(
      "SELECT attempt,status FROM attempts WHERE job_id=$1 ORDER BY id DESC LIMIT 1",
      [job.id],
    );
    if (rows[0]?.status === "running") {
      await client.query(
        "INSERT INTO attempts(job_id,attempt,status,detail) VALUES($1,$2,$3,$4)",
        [
          job.id,
          rows[0].attempt,
          "interrupted",
          "Previous execution did not record a terminal event before restart",
        ],
      );
    }
    await client.query(
      "INSERT INTO attempts(job_id,attempt,status,detail) VALUES($1,$2,$3,$4)",
      [job.id, job.attemptsMade + 1, "running", "Worker started"],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
