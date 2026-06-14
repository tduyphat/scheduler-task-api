import { randomUUID } from 'node:crypto';

import { computeNextCronRun } from './domain.js';
import { httpError } from './errors.js';

function clone(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value));
}

function normalizeNow(now) {
  return now instanceof Date ? new Date(now) : new Date(now ?? Date.now());
}

function createScheduleRecord(input, now = new Date()) {
  const createdAt = normalizeNow(now);
  const scheduleAt = input.scheduleAt ? normalizeNow(input.scheduleAt) : null;
  const cronExpr = input.cronExpr ?? null;

  return {
    id: randomUUID(),
    title: input.title,
    description: input.description ?? null,
    taskType: input.taskType,
    source: input.source ?? 'manual',
    payload: clone(input.payload ?? {}),
    scheduleAt,
    cronExpr,
    timezone: input.timezone ?? 'UTC',
    status: 'pending',
    lastRunStatus: null,
    attempts: 0,
    maxAttempts: input.maxAttempts ?? 3,
    retryDelaySeconds: input.retryDelaySeconds ?? 30,
    nextRunAt: normalizeNow(input.nextRunAt ?? scheduleAt ?? createdAt),
    lastError: null,
    lockedAt: null,
    lockedBy: null,
    completedAt: null,
    cancelledAt: null,
    externalRef: input.externalRef ?? null,
    lastResult: null,
    createdAt,
    updatedAt: createdAt
  };
}

function toList(filters) {
  return filters && typeof filters === 'object' ? filters : {};
}

function isFinalStatus(status) {
  return ['success', 'failed', 'cancelled'].includes(status);
}

export function createMemoryScheduleRepository(options = {}) {
  const schedules = new Map();
  const runs = new Map();

  return {
    async init() {},
    async ping() {
      return true;
    },
    async close() {},
    async createSchedule(input) {
      const schedule = createScheduleRecord(input, input.createdAt ?? new Date());
      schedules.set(schedule.id, schedule);
      runs.set(schedule.id, []);
      return clone(schedule);
    },
    async listSchedules(filters = {}) {
      const normalized = toList(filters);
      let items = Array.from(schedules.values());

      if (normalized.status) {
        items = items.filter((schedule) => schedule.status === normalized.status);
      }
      if (normalized.taskType) {
        items = items.filter((schedule) => schedule.taskType === normalized.taskType);
      }
      if (normalized.source) {
        items = items.filter((schedule) => schedule.source === normalized.source);
      }

      items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return items.map((schedule) => clone(schedule));
    },
    async getSchedule(id) {
      const schedule = schedules.get(id);
      return schedule ? clone(schedule) : null;
    },
    async getScheduleRuns(id) {
      const history = runs.get(id) ?? [];
      return history.map((run) => clone(run));
    },
    async cancelSchedule(id) {
      const schedule = schedules.get(id);
      if (!schedule) {
        return null;
      }

      if (isFinalStatus(schedule.status)) {
        return clone(schedule);
      }

      schedule.status = 'cancelled';
      schedule.cancelledAt = new Date();
      schedule.updatedAt = new Date();
      schedule.lockedAt = null;
      schedule.lockedBy = null;
      return clone(schedule);
    },
    async claimDueSchedule(now = new Date(), workerId = 'memory-worker') {
      const due = Array.from(schedules.values())
        .filter((schedule) => ['pending', 'retrying'].includes(schedule.status) && schedule.cancelledAt === null && schedule.nextRunAt && schedule.nextRunAt <= now)
        .sort((a, b) => a.nextRunAt.getTime() - b.nextRunAt.getTime() || a.createdAt.getTime() - b.createdAt.getTime())[0];

      if (!due) {
        return null;
      }

      due.status = 'running';
      due.attempts += 1;
      due.lockedAt = normalizeNow(now);
      due.lockedBy = workerId;
      due.updatedAt = new Date(due.lockedAt);

      return clone(due);
    },
    async completeScheduleRun({ schedule, outcome, finishedAt = new Date() }) {
      const stored = schedules.get(schedule.id);
      if (!stored) {
        throw httpError(404, `Schedule not found: ${schedule.id}`);
      }

      const finished = normalizeNow(finishedAt);
      const isRecurring = Boolean(stored.cronExpr);
      const attemptNumber = stored.attempts;
      const run = {
        id: randomUUID(),
        scheduleId: stored.id,
        attemptNumber,
        status: outcome.status,
        result: outcome.result ?? null,
        error: outcome.error ?? null,
        startedAt: stored.lockedAt ?? finished,
        finishedAt: finished,
        createdAt: finished
      };

      const nextState = {
        status: stored.status,
        lastRunStatus: outcome.status,
        lastError: outcome.status === 'failed' ? run.error : null,
        lastResult: outcome.status === 'success' ? clone(outcome.result ?? null) : null,
        completedAt: stored.completedAt,
        nextRunAt: stored.nextRunAt,
        attempts: stored.attempts,
        lockedAt: null,
        lockedBy: null,
        updatedAt: finished
      };

      if (outcome.status === 'success') {
        nextState.attempts = 0;
        if (isRecurring && stored.cronExpr) {
          nextState.status = 'pending';
          nextState.nextRunAt = computeNextCronRun(stored.cronExpr, finished);
        } else {
          nextState.status = 'success';
          nextState.nextRunAt = null;
          nextState.completedAt = finished;
        }
      } else {
        const hasRetryBudget = stored.attempts < stored.maxAttempts;

        if (hasRetryBudget) {
          nextState.status = 'retrying';
          nextState.nextRunAt = new Date(finished.getTime() + stored.retryDelaySeconds * 1000);
        } else if (isRecurring && stored.cronExpr) {
          nextState.status = 'pending';
          nextState.nextRunAt = computeNextCronRun(stored.cronExpr, finished);
          nextState.attempts = 0;
        } else {
          nextState.status = 'failed';
          nextState.nextRunAt = null;
          nextState.completedAt = finished;
        }
      }

      Object.assign(stored, nextState);
      runs.get(stored.id).push(run);

      return {
        schedule: clone(stored),
        run: clone(run)
      };
    }
  };
}
