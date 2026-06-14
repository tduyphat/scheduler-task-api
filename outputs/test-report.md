# Test Report

## Environment

- Windows with WSL2 enabled
- Node.js LTS via `nvm`
- Docker Desktop installed for the compose flow

## Automated Tests

Command:

```powershell
npm test
```

Result:

```text
✔ creates, lists, details, and cancels schedules
✔ scheduler claims a due task and records the run
✔ renderTemplate fills placeholders from nested data
✔ normalizeScheduleInput accepts recurring schedules
✔ computeNextCronRun returns a future time
```

Summary:

- 5 tests passed
- 0 tests failed

## Docker Verification

Commands:

```powershell
docker compose up --build
docker compose ps
Invoke-RestMethod http://localhost:3000/health
Invoke-RestMethod http://localhost:3000/ready
```

Result:

- Postgres container became healthy
- API container started on port `3000`
- `GET /health` returned `ok`
- `GET /ready` returned `ready`

## What the tests covered

- HTTP create/list/detail/cancel flow
- Scheduler claim and completion flow
- Template rendering helper
- Schedule input normalization
- Cron next-run calculation
