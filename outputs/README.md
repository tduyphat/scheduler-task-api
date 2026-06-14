# Schedule Task Application

Backend API for creating, listing, running, retrying, and cancelling scheduled tasks.

## Included

- `POST /api/schedules`
- `POST /api/schedules/push`
- `GET /api/schedules`
- `GET /api/schedules/:id`
- `PATCH /api/schedules/:id/cancel`
- `GET /health`
- `GET /ready`
- Swagger UI at `/docs`
- OpenAPI JSON at `/openapi.json`

## Docker Compose

1. Make sure Docker Desktop is running.
2. From the project root, start the stack:

```powershell
docker compose up --build
```

3. Open these URLs once the logs show the API is listening:

- API docs: `http://localhost:3000/docs`
- Health check: `http://localhost:3000/health`
- Readiness check: `http://localhost:3000/ready`

4. Stop the stack when you're done:

```powershell
docker compose down
```

## Bruno Collection

Use the real Bruno collection in [`bruno-collection`](bruno-collection/README.md). It uses Bruno's OpenCollection YAML format.

## Docker Runbook

See [`docker-compose-runbook.md`](docker-compose-runbook.md) for the exact start and verification steps.

## Tests

```powershell
npm test
```
