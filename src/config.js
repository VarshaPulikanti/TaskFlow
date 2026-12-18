import Redis from "ioredis";
import pg from "pg";
export const connection = new Redis(
  process.env.REDIS_URL || "redis://localhost:6379",
  { maxRetriesPerRequest: null },
);
export const db = new pg.Pool({
  connectionString:
    process.env.DATABASE_URL ||
    "postgres://taskflow:taskflow@localhost:5432/taskflow",
});
export async function init() {
  const client = await db.connect();
  try {
    await client.query("SELECT pg_advisory_lock(123456789)");
    await client.query(
      `CREATE TABLE IF NOT EXISTS jobs(id text PRIMARY KEY, type text NOT NULL, payload jsonb NOT NULL, priority integer NOT NULL, created_at timestamptz DEFAULT now()); CREATE TABLE IF NOT EXISTS attempts(id bigserial PRIMARY KEY, job_id text REFERENCES jobs(id), attempt integer, status text, detail text, created_at timestamptz DEFAULT now());`,
    );
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock(123456789)");
    } finally {
      client.release();
    }
  }
}
export async function upgrade() {
  await init();
  const c = await db.connect();
  try {
    await c.query("SELECT pg_advisory_lock(123456789)");
    await c.query(
      `CREATE TABLE IF NOT EXISTS users(id text PRIMARY KEY,email text UNIQUE NOT NULL,password text NOT NULL); ALTER TABLE jobs ADD COLUMN IF NOT EXISTS owner text; ALTER TABLE jobs ADD COLUMN IF NOT EXISTS options jsonb; ALTER TABLE jobs ADD COLUMN IF NOT EXISTS dispatched boolean DEFAULT true; ALTER TABLE jobs ADD COLUMN IF NOT EXISTS cancelled boolean DEFAULT false; CREATE TABLE IF NOT EXISTS schedules(id text PRIMARY KEY,owner text NOT NULL,cron text NOT NULL,spec jsonb NOT NULL,next_at timestamptz NOT NULL); CREATE TABLE IF NOT EXISTS workers(id text PRIMARY KEY,heartbeat timestamptz NOT NULL,concurrency integer NOT NULL); CREATE INDEX IF NOT EXISTS attempts_job_idx ON attempts(job_id,id);`,
    );
  } finally {
    try {
      await c.query("SELECT pg_advisory_unlock(123456789)");
    } finally {
      c.release();
    }
  }
}
