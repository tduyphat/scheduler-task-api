import assert from 'node:assert/strict';
import test from 'node:test';

import { buildApp } from '../src/app.js';
import { createMemoryScheduleRepository } from '../src/repository-memory.js';

function createConfig() {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 0,
    databaseUrl: 'postgres://unused',
    dataDir: process.cwd(),
    schedulerIntervalMs: 50,
    schedulerWorkerId: 'test-worker',
    defaultMaxAttempts: 2,
    defaultRetryDelaySeconds: 1,
    mailFrom: 'noreply@example.com',
    smtp: {}
  };
}

function createExecutorSpy() {
  const calls = [];
  return {
    calls,
    executor: {
      async execute(schedule) {
        calls.push(schedule.id);
        return {
          ok: true,
          taskType: schedule.taskType
        };
      }
    }
  };
}

async function withApp(run) {
  const repository = createMemoryScheduleRepository();
  const { executor, calls } = createExecutorSpy();
  const app = await buildApp({
    config: createConfig(),
    repository,
    executor,
    logger: false,
    enableDocs: false,
    startScheduler: false
  });

  try {
    return await run({ app, repository, calls });
  } finally {
    await app.close();
  }
}

test('creates, lists, details, and cancels schedules', async () => {
  await withApp(async ({ app }) => {
    const scheduleAt = new Date(Date.now() + 60_000).toISOString();

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/schedules',
      payload: {
        title: 'Read a file',
        taskType: 'read_file',
        payload: {
          path: 'demo.txt'
        },
        scheduleAt
      }
    });

    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json();
    assert.equal(created.title, 'Read a file');
    assert.equal(created.taskType, 'READ_FILE');
    assert.equal(created.status, 'pending');

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/schedules'
    });

    assert.equal(listResponse.statusCode, 200);
    assert.equal(listResponse.json().length, 1);

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/schedules/${created.id}`
    });

    assert.equal(detailResponse.statusCode, 200);
    const detail = detailResponse.json();
    assert.equal(detail.id, created.id);
    assert.ok(Array.isArray(detail.runs));
    assert.equal(detail.runs.length, 0);

    const cancelResponse = await app.inject({
      method: 'PATCH',
      url: `/api/schedules/${created.id}/cancel`
    });

    assert.equal(cancelResponse.statusCode, 200);
    assert.equal(cancelResponse.json().status, 'cancelled');
  });
});

test('scheduler claims a due task and records the run', async () => {
  await withApp(async ({ app, calls }) => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/schedules/push',
      payload: {
        title: 'Immediate push',
        taskType: 'template_fill',
        payload: {
          template: 'Hello {{name}}',
          data: {
            name: 'Codex'
          }
        }
      }
    });

    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json();

    await app.services.scheduler.runOnce();

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/schedules/${created.id}`
    });

    assert.equal(detailResponse.statusCode, 200);
    const detail = detailResponse.json();
    assert.equal(detail.status, 'success');
    assert.equal(detail.lastRunStatus, 'success');
    assert.equal(detail.runs.length, 1);
    assert.equal(calls.length, 1);
  });
});
