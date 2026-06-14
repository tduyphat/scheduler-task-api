# Docker Compose Runbook

This is the exact local flow used to start and verify the app.

## 1. Start the stack

```powershell
docker compose up --build
```

Result:

- Postgres image pulled and started
- API image built locally
- `schedule-task-db` reported healthy
- `schedule-task-api` started on port `3000`

## 2. Check container status

```powershell
docker compose ps
```

Expected status:

- `schedule-task-db` = healthy
- `schedule-task-api` = up

## 3. Check health

```powershell
Invoke-RestMethod http://localhost:3000/health
```

Expected fields:

- `status: ok`
- `service: schedule-task-api`
- scheduler status included

## 4. Check readiness

```powershell
Invoke-RestMethod http://localhost:3000/ready
```

Expected fields:

- `status: ready`
- `database: ok`
- scheduler status included

## 5. Stop the stack

```powershell
docker compose down
```
