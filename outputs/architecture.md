# Architecture

This app is a small scheduler service with four main layers:

## 1. HTTP layer

Fastify exposes the API endpoints, request validation, the health checks, and Swagger/OpenAPI docs.

## 2. Domain layer

Shared helpers normalize task types, validate payloads, compute cron-based next run times, and render templates.

## 3. Persistence layer

Postgres stores the schedule definitions and the run history. The scheduler claims a due task inside a transaction using `FOR UPDATE SKIP LOCKED` so one task is not executed twice.

## 4. Execution layer

The executor handles the supported task types:

- read a file
- import multiple files
- render a template with variables
- send email through SMTP or a local JSON transport fallback

## Runtime flow

1. A client creates a schedule through the API.
2. The schedule is stored with a `nextRunAt` value.
3. The scheduler loop polls for due work.
4. A worker claims one due task, marks it running, and executes it.
5. The result is written to `schedule_runs` and the schedule is updated.
6. Failures move into `retrying` until retry attempts are exhausted.
7. Recurring schedules compute the next cron occurrence and stay active.

## Docker

`docker compose` runs two containers:

- `db`: Postgres
- `api`: the Node service

That keeps local setup close to production and satisfies the Docker Compose requirement.
