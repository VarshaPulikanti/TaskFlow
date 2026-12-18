# TaskFlow — Distributed Background Job Processing System

TaskFlow is a distributed background job processing system that executes time-consuming tasks asynchronously without blocking the main application. It supports real file-processing workloads, priority-based scheduling, automatic retries, recurring jobs and worker crash recovery.

## Problem Statement

Operations such as generating invoices, processing reports and resizing images can increase API response times when executed synchronously.

TaskFlow addresses this problem by separating job submission from execution through a Redis-backed job queue and independently scalable workers.

## Technology Stack

| Technology | Purpose |
|---|---|
| React.js | Interactive operations dashboard |
| Node.js | Backend runtime |
| Express.js | REST API |
| Redis | Job queue storage and coordination |
| BullMQ | Job scheduling, retries and worker management |
| PostgreSQL | Job metadata, users and execution history |
| Docker | Containerization |
| Docker Compose | Multi-container orchestration |
| JWT | Authentication |

## Key Features

- Asynchronous background job processing
- Real PDF invoice generation
- CSV sales report generation
- Image resizing and PNG compression
- Horizontally scalable workers
- Priority-based job scheduling
- Delayed job execution
- Automatic retries with exponential backoff
- Worker crash recovery
- Cron-based recurring jobs
- Worker heartbeat and health monitoring
- Persistent execution history
- Manual retry and queued job cancellation
- JWT authentication and job ownership verification
- Authenticated artifact downloads
- Repeat-safe artifact filenames

## System Architecture

```mermaid
flowchart TD
    A[React Dashboard] --> B[Express REST API]
    B --> C[(PostgreSQL)]
    B --> D[Job Dispatcher]
    D --> E[(Redis / BullMQ)]
    E --> F[Worker 1]
    E --> G[Worker 2]
    E --> H[Worker 3]
    F --> I[Shared Artifact Storage]
    G --> I
    H --> I
    F --> C
    G --> C
    H --> C
    B --> I
```

### Job Execution Flow

1. A user submits a job through the React dashboard.
2. The Express API authenticates the user and validates the payload.
3. Job metadata is persisted in PostgreSQL.
4. The dispatcher adds the job to the BullMQ queue.
5. An available worker processes the job.
6. Execution events are recorded in PostgreSQL.
7. Generated files are saved in shared artifact storage.
8. The dashboard displays the job status, result and download option.

BullMQ manages queue state, retries and stalled-job recovery. PostgreSQL maintains persistent application metadata and execution history.

## Supported Jobs

| Job Type | Description |
|---|---|
| invoice | Generates downloadable PDF invoices |
| csv | Generates downloadable CSV sales reports |
| image | Resizes uploaded images and produces PNG output |
| report | Calculates count and sum of numeric values |
| uppercase | Converts text to uppercase |
| flaky | Simulates temporary failure to test retries |

The invoice, CSV and image tasks perform actual file-processing operations. The flaky task intentionally fails on its first attempt to demonstrate fault tolerance.

## Running Locally

### Prerequisites

- Docker Desktop
- Docker Compose
- Node.js and npm for local testing

If an older TaskFlow stack is running, stop it from its original directory using:

```bash
docker compose down
```

Do not use the `-v` option unless you intend to delete its stored data.

From the TaskFlow project directory, run:

```bash
docker compose -p taskflow-v3 up -d --build --scale worker=3
```

Open:

```text
http://localhost:3000
```

Register an account and start submitting jobs.

The default configuration uses three workers, each with a concurrency of three, providing nine concurrent job slots.

The API and workers share a Docker artifact volume.

## Example Job Payloads

### PDF Invoice

Select the `invoice` task.

```json
{
  "customer": "Rahul Sharma",
  "items": [
    {
      "name": "Laptop",
      "quantity": 1,
      "unitPriceCents": 5500000
    },
    {
      "name": "Mouse",
      "quantity": 2,
      "unitPriceCents": 75000
    }
  ]
}
```

Amounts are represented in INR minor units (paise).

### CSV Report

Select the `csv` task.

```json
{
  "rows": [
    {
      "product": "Laptop",
      "quantity": 2,
      "unitPriceCents": 5500000
    },
    {
      "product": "Mouse",
      "quantity": 5,
      "unitPriceCents": 75000
    }
  ]
}
```

### Image Processing

Select the `image` task and upload a PNG, JPEG or WebP image through the dashboard.

The worker resizes the image within the requested dimensions and generates a compressed PNG file. The output file is not guaranteed to be smaller than the original file in bytes.

### Automatic Retry

Select the `flaky` task.

```json
{}
```

Set retries to 3 and submit the job. The first attempt intentionally fails, and BullMQ automatically retries the execution.

## Performance Benchmark

A local scalability benchmark was conducted using identical CSV generation workloads with one, two and three Dockerized workers.

### Workload

- 30 concurrently submitted jobs
- 500 rows per CSV file
- 15,000 total rows per benchmark
- 3 concurrent job slots per worker

### Observed Results

| Workers | Concurrency Capacity | Completed Jobs | Execution Time | Throughput |
|---|---:|---:|---:|---:|
| 1 | 3 | 30 | 1.530 s | 19.61 jobs/s |
| 2 | 6 | 30 | 0.863 s | 34.76 jobs/s |
| 3 | 9 | 30 | 0.831 s | 36.10 jobs/s |

Compared with a single worker, the three-worker configuration achieved:

- 84.1% higher observed throughput
- 45.7% lower execution time
- Approximately 1.84x speedup

These measurements were recorded on December 17, 2026, using a local Docker environment.

The results represent one measured run per configuration and include API submission and status-polling overhead. They demonstrate observed scalability improvements but do not establish maximum production capacity or guaranteed linear scaling.

### Reproduce the Benchmark

Run each configuration sequentially and allow the workers to initialize before starting the benchmark.

```bash
docker compose -p taskflow-v3 up -d --scale worker=1
node scripts/benchmark.mjs

docker compose -p taskflow-v3 up -d --scale worker=2
node scripts/benchmark.mjs

docker compose -p taskflow-v3 up -d --scale worker=3
node scripts/benchmark.mjs
```

For more reliable performance evaluation, repeat each configuration several times on an otherwise idle system and report median results.

## Fault Tolerance

### Automatic Retries

Failed jobs are automatically retried according to their configured retry limit. Exponential backoff introduces increasing delays between retries.

### Worker Crash Recovery

Worker crash recovery was verified by forcefully terminating a Docker worker while it was executing a background job.

The recorded execution history was:

| Event | Status |
|---|---|
| Original execution | Running |
| Worker terminated | Interrupted |
| Recovered execution | Running |
| Intentional temporary failure | Failed |
| Automatic retry | Running |
| Final execution | Completed |

The job successfully completed without manual resubmission.

BullMQ handles stalled-job detection and recovery, while PostgreSQL records interrupted executions and subsequent execution events.

### Repeat-Safe Artifact Generation

Generated files use stable job identifiers and atomic file replacement to prevent duplicate final filenames during repeated execution.

This provides limited output-level idempotency, not exactly-once execution.

## Worker Monitoring

Workers update their heartbeat in PostgreSQL every five seconds.

The dashboard displays worker availability and configured concurrency. Workers with stale heartbeats are marked offline.

Worker heartbeat monitoring is separate from BullMQ's stalled-job recovery mechanism.

## Recurring Jobs

TaskFlow supports cron-based recurring job scheduling in UTC.

Scheduled jobs are automatically submitted when due. Missed occurrences are coalesced rather than replayed individually.

## Authentication and Security

- Salted password hashing using scrypt
- Signed JWT authentication
- Job ownership verification
- Authenticated artifact downloads
- Parameterized SQL queries
- Job payload validation

The default Docker configuration is intended for local development. Configure a strong JWT_SECRET before using the application outside a local environment.

Do not expose the development stack publicly.

## Testing

Run unit tests:

```bash
npm test
```

Verified results:

```text
Total tests: 15
Passed: 15
Failed: 0
```

Run the integration smoke test with the Docker stack running:

```bash
node scripts/smoke.mjs
```

Verified output:

```text
Integration smoke passed
```

### Verification Summary

- Docker deployment: Passed
- Three-worker configuration: Passed
- Unit tests: 15/15 passed
- CSV generation and authenticated download: Passed
- PDF invoice generation: Passed
- Image resizing: Passed
- Automatic retries: Passed
- Worker crash recovery: Passed
- Comparative scalability benchmark: Completed

The codebase was formatted using Prettier, rebuilt in Docker and successfully retested.

## Project Structure

```text
taskflow/
├── public/
│   ├── app.js
│   ├── index.html
│   └── style.css
├── scripts/
│   ├── benchmark.mjs
│   └── smoke.mjs
├── src/
│   ├── artifacts.js
│   ├── auth.js
│   ├── config.js
│   ├── history.js
│   ├── job-view.js
│   ├── server.js
│   ├── settings.js
│   ├── validate.js
│   └── worker.js
├── test/
│   ├── artifacts.test.js
│   ├── auth.test.js
│   ├── reliability.test.js
│   └── tasks.test.js
├── compose.yaml
├── Dockerfile
├── package.json
└── README.md
```

## Limitations

- Single Redis and PostgreSQL instances.
- Single API dispatcher.
- At-least-once job processing rather than exactly-once execution.
- No production rate limiting or artifact retention policy.
- Image data is stored inline in job payloads.
- Stable artifact filenames prevent duplicate final files, not duplicate computation.
- Dashboard statistics cover the latest 100 owned jobs.
- Basic CSV formula protection.
- PDF invoices are demonstration documents, not tax-compliant invoices.
- Local Docker deployment has been verified, but production deployment has not been evaluated.

## Future Scope

Potential production-oriented improvements include object storage, distributed tracing, database replication, Redis high availability, artifact retention policies and automated worker scaling.

## Conclusion

TaskFlow demonstrates asynchronous job processing, distributed worker coordination, horizontal scaling, persistent execution tracking and fault-tolerant execution using practical file-processing workloads.