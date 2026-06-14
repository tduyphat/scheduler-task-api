import assert from 'node:assert/strict';
import test from 'node:test';

import { computeNextCronRun, normalizeScheduleInput, renderTemplate } from '../src/domain.js';

test('renderTemplate fills placeholders from nested data', () => {
  const output = renderTemplate('Hello {{user.name}}, your id is {{user.id}}.', {
    user: {
      name: 'Ava',
      id: 42
    }
  });

  assert.equal(output, 'Hello Ava, your id is 42.');
});

test('normalizeScheduleInput accepts recurring schedules', () => {
  const normalized = normalizeScheduleInput(
    {
      title: 'Morning email',
      taskType: 'send_email',
      payload: {
        to: 'team@example.com',
        subject: 'Morning',
        body: 'Hello'
      },
      cronExpr: '0 9 * * *'
    },
    {
      now: new Date('2026-06-14T00:00:00.000Z'),
      allowImmediate: false,
      defaultMaxAttempts: 3,
      defaultRetryDelaySeconds: 30
    }
  );

  assert.equal(normalized.taskType, 'SEND_EMAIL');
  assert.equal(normalized.cronExpr, '0 9 * * *');
  assert.ok(normalized.nextRunAt instanceof Date);
});

test('computeNextCronRun returns a future time', () => {
  const from = new Date('2026-06-14T00:00:00.000Z');
  const next = computeNextCronRun('0 0 * * *', from);

  assert.ok(next instanceof Date);
  assert.ok(next.getTime() > from.getTime());
});
