# API Collection

Set `BASE_URL=http://localhost:3000`.

## 1. Create a schedule

```powershell
curl -X POST "$env:BASE_URL/api/schedules" `
  -H "Content-Type: application/json" `
  -d '{
    "title": "Read demo file",
    "taskType": "READ_FILE",
    "payload": {
      "path": "demo.txt"
    },
    "scheduleAt": "2026-06-14T12:00:00.000Z"
  }'
```

## 2. Push an immediate task

```powershell
curl -X POST "$env:BASE_URL/api/schedules/push" `
  -H "Content-Type: application/json" `
  -d '{
    "title": "Template task",
    "taskType": "TEMPLATE_FILL",
    "payload": {
      "template": "Hello {{name}}",
      "data": {
        "name": "Codex"
      }
    }
  }'
```

## 3. List schedules

```powershell
curl "$env:BASE_URL/api/schedules"
```

## 4. Get schedule detail

```powershell
curl "$env:BASE_URL/api/schedules/<id>"
```

## 5. Cancel a schedule

```powershell
curl -X PATCH "$env:BASE_URL/api/schedules/<id>/cancel"
```

## 6. Health and readiness

```powershell
curl "$env:BASE_URL/health"
curl "$env:BASE_URL/ready"
```
