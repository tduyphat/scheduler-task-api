# Schedule Task Application

Backend API for creating, listing, running, retrying, and cancelling scheduled tasks.

## What It Includes

- `POST /api/schedules`
- `POST /api/schedules/push`
- `GET /api/schedules`
- `GET /api/schedules/:id`
- `PATCH /api/schedules/:id/cancel`
- `GET /health`
- `GET /ready`
- Swagger UI at `/docs`
- OpenAPI JSON at `/openapi.json`

Supported task types:

- `READ_FILE`
- `IMPORT_FILES`
- `TEMPLATE_FILL`
- `SEND_EMAIL`

## Prerequisites

- Windows with `WSL2` and virtualization enabled
- Docker Desktop
- Node.js LTS through `nvm`

## Docker Compose

1. Make sure Docker Desktop is running.
2. Start the stack:

```powershell
docker compose up --build
```

3. Open:

- API docs: `http://localhost:3000/docs`
- Health check: `http://localhost:3000/health`
- Readiness check: `http://localhost:3000/ready`

4. Stop it when you're done:

```powershell
docker compose down
```

## Running Tests

```powershell
npm test
```

## Bruno Collection

Use the real Bruno collection in [`outputs/bruno-collection`](outputs/bruno-collection/README.md).

## Notes

- The scheduler uses a database-backed claim step, so one task is only picked up once.
- Recurring tasks keep rescheduling themselves after each run.
- Failed runs are retried up to the configured retry limit.
- If SMTP is not configured, email tasks use a local JSON transport fallback so the flow still works in development.
