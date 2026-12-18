export async function jobView(row, job) {
  const status = job ? await job.getState() : "not-enqueued";
  return {
    ...row,
    status,
    attempts: job?.attemptsMade ?? 0,
    result: status === "completed" ? job.returnvalue : null,
    error: status === "failed" ? job.failedReason : null,
  };
}
