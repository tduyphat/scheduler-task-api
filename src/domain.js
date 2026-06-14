import cronParser from 'cron-parser';

import { httpError } from './errors.js';

export const TASK_TYPES = Object.freeze([
  'READ_FILE',
  'IMPORT_FILES',
  'TEMPLATE_FILL',
  'SEND_EMAIL'
]);

export const SCHEDULE_STATUSES = Object.freeze([
  'pending',
  'running',
  'retrying',
  'success',
  'failed',
  'cancelled'
]);

export const RUN_STATUSES = Object.freeze(['success', 'failed']);

const ISO_FIELDS = new Set([
  'scheduleAt',
  'nextRunAt',
  'lockedAt',
  'completedAt',
  'cancelledAt',
  'createdAt',
  'updatedAt',
  'startedAt',
  'finishedAt'
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toDate(value, label) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw httpError(400, `${label} must be a valid date-time value.`);
  }

  return date;
}

function parseTaskType(value) {
  if (typeof value !== 'string') {
    throw httpError(400, 'taskType is required.');
  }

  const normalized = value.trim().replace(/[\s-]+/g, '_').toUpperCase();
  if (!TASK_TYPES.includes(normalized)) {
    throw httpError(400, `Unsupported taskType: ${value}`);
  }

  return normalized;
}

export function validateTaskPayload(taskType, payload) {
  if (!isPlainObject(payload)) {
    throw httpError(400, 'payload must be an object.');
  }

  switch (taskType) {
    case 'READ_FILE': {
      const filePath = payload.path ?? payload.filePath;
      if (typeof filePath !== 'string' || !filePath.trim()) {
        throw httpError(400, 'READ_FILE tasks require payload.path or payload.filePath.');
      }
      break;
    }
    case 'IMPORT_FILES': {
      if (!Array.isArray(payload.files) || payload.files.length === 0) {
        throw httpError(400, 'IMPORT_FILES tasks require payload.files with at least one entry.');
      }
      break;
    }
    case 'TEMPLATE_FILL': {
      if (typeof payload.template !== 'string' || !payload.template.trim()) {
        throw httpError(400, 'TEMPLATE_FILL tasks require payload.template.');
      }
      if (payload.data !== undefined && !isPlainObject(payload.data)) {
        throw httpError(400, 'TEMPLATE_FILL payload.data must be an object when provided.');
      }
      break;
    }
    case 'SEND_EMAIL': {
      if (payload.to === undefined || payload.subject === undefined || payload.body === undefined) {
        throw httpError(400, 'SEND_EMAIL tasks require payload.to, payload.subject, and payload.body.');
      }
      if (typeof payload.subject !== 'string' || !payload.subject.trim()) {
        throw httpError(400, 'SEND_EMAIL payload.subject must be a non-empty string.');
      }
      if (typeof payload.body !== 'string' || !payload.body.trim()) {
        throw httpError(400, 'SEND_EMAIL payload.body must be a non-empty string.');
      }
      break;
    }
    default:
      break;
  }
}

export function normalizeScheduleInput(body, options = {}) {
  const now = options.now ?? new Date();
  const allowImmediate = options.allowImmediate ?? false;
  const defaultMaxAttempts = options.defaultMaxAttempts ?? 3;
  const defaultRetryDelaySeconds = options.defaultRetryDelaySeconds ?? 30;

  if (!isPlainObject(body)) {
    throw httpError(400, 'Request body must be a JSON object.');
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) {
    throw httpError(400, 'title is required.');
  }

  const taskType = parseTaskType(body.taskType);
  validateTaskPayload(taskType, body.payload);

  const scheduleAt = body.scheduleAt === undefined || body.scheduleAt === null ? null : toDate(body.scheduleAt, 'scheduleAt');
  const cronExpr = typeof body.cronExpr === 'string' ? body.cronExpr.trim() : '';

  if (scheduleAt && cronExpr) {
    throw httpError(400, 'Provide either scheduleAt or cronExpr, not both.');
  }

  if (!scheduleAt && !cronExpr && !allowImmediate) {
    throw httpError(400, 'Either scheduleAt or cronExpr is required.');
  }

  let nextRunAt = now;
  if (scheduleAt) {
    nextRunAt = scheduleAt;
  } else if (cronExpr) {
    nextRunAt = computeNextCronRun(cronExpr, now);
  }

  return {
    title,
    description: typeof body.description === 'string' ? body.description.trim() : null,
    taskType,
    payload: body.payload,
    scheduleAt,
    cronExpr: cronExpr || null,
    timezone: typeof body.timezone === 'string' && body.timezone.trim() ? body.timezone.trim() : 'UTC',
    maxAttempts: Number.isInteger(body.maxAttempts) && body.maxAttempts > 0 ? body.maxAttempts : defaultMaxAttempts,
    retryDelaySeconds: Number.isInteger(body.retryDelaySeconds) && body.retryDelaySeconds > 0 ? body.retryDelaySeconds : defaultRetryDelaySeconds,
    externalRef: typeof body.externalRef === 'string' && body.externalRef.trim() ? body.externalRef.trim() : null,
    nextRunAt,
    source: body.source ?? null
  };
}

export function computeNextCronRun(cronExpr, from = new Date()) {
  if (typeof cronExpr !== 'string' || !cronExpr.trim()) {
    throw httpError(400, 'cronExpr is required.');
  }

  const parser = cronParser.parseExpression ?? cronParser.CronExpressionParser?.parse;
  if (!parser) {
    throw httpError(500, 'Cron parser is not available.');
  }

  let interval;
  try {
    interval = parser(cronExpr, { currentDate: from });
  } catch (error) {
    throw httpError(400, `Invalid cron expression: ${cronExpr}`);
  }

  const next = typeof interval.next === 'function' ? interval.next() : interval;
  const nextDate = next instanceof Date ? next : next?.toDate?.() ?? new Date(next);

  if (Number.isNaN(nextDate.getTime())) {
    throw httpError(400, `Unable to calculate next run for cron expression: ${cronExpr}`);
  }

  return nextDate;
}

export function renderTemplate(template, data = {}) {
  if (typeof template !== 'string') {
    throw httpError(400, 'Template must be a string.');
  }

  const context = isPlainObject(data) ? data : {};

  const resolveValue = (pathExpression) => {
    const pathSegments = pathExpression.split('.');
    let current = context;

    for (const segment of pathSegments) {
      if (!isPlainObject(current) && !Array.isArray(current)) {
        return '';
      }

      current = current?.[segment];
      if (current === undefined || current === null) {
        return '';
      }
    }

    if (typeof current === 'object') {
      return JSON.stringify(current);
    }

    return String(current);
  };

  return template.replace(/{{\s*([a-zA-Z0-9_.-]+)\s*}}/g, (_, expression) => resolveValue(expression));
}

function serializeValue(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => serializeValue(item));
  }

  if (isPlainObject(value)) {
    const result = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = serializeValue(item);
    }
    return result;
  }

  return value;
}

export function serializeSchedule(schedule, options = {}) {
  if (!schedule) {
    return null;
  }

  const result = {
    id: schedule.id,
    title: schedule.title,
    description: schedule.description ?? null,
    taskType: schedule.taskType,
    source: schedule.source,
    payload: serializeValue(schedule.payload ?? {}),
    scheduleAt: schedule.scheduleAt ?? null,
    cronExpr: schedule.cronExpr ?? null,
    timezone: schedule.timezone ?? 'UTC',
    status: schedule.status,
    lastRunStatus: schedule.lastRunStatus ?? null,
    attempts: schedule.attempts ?? 0,
    maxAttempts: schedule.maxAttempts ?? 0,
    retryDelaySeconds: schedule.retryDelaySeconds ?? 0,
    nextRunAt: schedule.nextRunAt ?? null,
    lastError: schedule.lastError ?? null,
    lockedAt: schedule.lockedAt ?? null,
    lockedBy: schedule.lockedBy ?? null,
    completedAt: schedule.completedAt ?? null,
    cancelledAt: schedule.cancelledAt ?? null,
    externalRef: schedule.externalRef ?? null,
    lastResult: schedule.lastResult ?? null,
    createdAt: schedule.createdAt ?? null,
    updatedAt: schedule.updatedAt ?? null
  };

  if (options.runs) {
    result.runs = options.runs.map((run) => serializeRun(run));
  }

  for (const [key, value] of Object.entries(result)) {
    if (ISO_FIELDS.has(key) && value instanceof Date) {
      result[key] = value.toISOString();
    }
  }

  return result;
}

export function serializeRun(run) {
  if (!run) {
    return null;
  }

  const result = {
    id: run.id,
    scheduleId: run.scheduleId,
    attemptNumber: run.attemptNumber,
    status: run.status,
    result: serializeValue(run.result ?? null),
    error: run.error ?? null,
    startedAt: run.startedAt ?? null,
    finishedAt: run.finishedAt ?? null,
    createdAt: run.createdAt ?? null
  };

  for (const [key, value] of Object.entries(result)) {
    if (ISO_FIELDS.has(key) && value instanceof Date) {
      result[key] = value.toISOString();
    }
  }

  return result;
}
