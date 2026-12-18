export function workerSettings(env) {
  function integer(name, fallback, min, max) {
    const value = Number(env[name] ?? fallback);
    if (!Number.isInteger(value) || value < min || value > max)
      throw Error(`Invalid ${name}`);
    return value;
  }
  return {
    concurrency: integer("WORKER_CONCURRENCY", 3, 1, 100),
    duration: integer("TASK_DURATION_MS", 1500, 0, 60000),
  };
}
