import { TASK_TYPES, serializeSchedule } from './domain.js';
import { httpError } from './errors.js';

function taskSchema() {
  return {
    type: 'string',
    description: `Supported task types: ${TASK_TYPES.join(', ')}`
  };
}

function scheduleBodySchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'taskType', 'payload'],
    properties: {
      title: { type: 'string', minLength: 1 },
      description: { type: 'string' },
      taskType: taskSchema(),
      payload: { type: 'object' },
      scheduleAt: { type: 'string' },
      cronExpr: { type: 'string' },
      timezone: { type: 'string' },
      maxAttempts: { type: 'integer', minimum: 1 },
      retryDelaySeconds: { type: 'integer', minimum: 1 },
      externalRef: { type: 'string' }
    }
  };
}

function scheduleResponseSchema() {
  return {
    type: 'object',
    additionalProperties: true,
    properties: {
      id: { type: 'string' },
      title: { type: 'string' },
      taskType: taskSchema(),
      source: { type: 'string' },
      status: { type: 'string' }
    }
  };
}

function listQuerySchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      status: { type: 'string' },
      taskType: taskSchema(),
      source: { type: 'string' },
      limit: { type: 'integer', minimum: 1, maximum: 500 },
      offset: { type: 'integer', minimum: 0 }
    }
  };
}

function normalizeListQuery(query) {
  const filters = {};

  if (query.status) {
    filters.status = String(query.status);
  }

  if (query.taskType) {
    filters.taskType = String(query.taskType).trim().replace(/[\s-]+/g, '_').toUpperCase();
  }

  if (query.source) {
    filters.source = String(query.source);
  }

  if (query.limit !== undefined) {
    filters.limit = Number.parseInt(query.limit, 10);
  }

  if (query.offset !== undefined) {
    filters.offset = Number.parseInt(query.offset, 10);
  }

  return filters;
}

async function createScheduleHandler(request, reply, context, allowImmediate) {
  const normalized = context.normalizeScheduleInput(request.body, {
    now: new Date(),
    allowImmediate,
    defaultMaxAttempts: context.config.defaultMaxAttempts,
    defaultRetryDelaySeconds: context.config.defaultRetryDelaySeconds
  });

  const schedule = await context.repository.createSchedule({
    title: normalized.title,
    description: normalized.description,
    taskType: normalized.taskType,
    payload: normalized.payload,
    scheduleAt: normalized.scheduleAt,
    cronExpr: normalized.cronExpr,
    timezone: normalized.timezone,
    maxAttempts: normalized.maxAttempts,
    retryDelaySeconds: normalized.retryDelaySeconds,
    externalRef: normalized.externalRef,
    source: allowImmediate ? 'external' : 'manual',
    nextRunAt: normalized.nextRunAt
  });

  reply.code(201).send(serializeSchedule(schedule));
}

export function registerRoutes(app, context) {
  app.setErrorHandler((error, request, reply) => {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    const payload = {
      error: {
        message: error.message ?? 'Internal Server Error'
      }
    };

    if (error.details !== undefined) {
      payload.error.details = error.details;
    }

    if (error.validation) {
      payload.error.details = error.validation;
    }

    request.log?.error?.({ err: error }, 'Request failed');
    reply.status(statusCode).send(payload);
  });

  app.get('/health', {
    schema: {
      tags: ['System'],
      summary: 'Health check',
      response: {
        200: {
          type: 'object',
          additionalProperties: true
        }
      }
    }
  }, async () => {
    return {
      status: 'ok',
      service: 'schedule-task-api',
      timestamp: new Date().toISOString(),
      uptimeMs: Math.round(process.uptime() * 1000),
      scheduler: context.scheduler?.getStatus?.() ?? null
    };
  });

  app.get('/ready', {
    schema: {
      tags: ['System'],
      summary: 'Readiness check',
      response: {
        200: {
          type: 'object',
          additionalProperties: true
        }
      }
    }
  }, async () => {
    try {
      await context.repository.ping();
    } catch (error) {
      throw httpError(503, 'Database is not ready.');
    }
    return {
      status: 'ready',
      timestamp: new Date().toISOString(),
      database: 'ok',
      scheduler: context.scheduler?.getStatus?.() ?? null
    };
  });

  app.post('/api/schedules', {
    schema: {
      tags: ['Schedules'],
      summary: 'Create a scheduled task',
      body: scheduleBodySchema(),
      response: {
        201: scheduleResponseSchema()
      }
    }
  }, async (request, reply) => {
    await createScheduleHandler(request, reply, context, false);
  });

  app.post('/api/schedules/push', {
    schema: {
      tags: ['Schedules'],
      summary: 'Push a task into the scheduler from an external system',
      body: scheduleBodySchema(),
      response: {
        201: scheduleResponseSchema()
      }
    }
  }, async (request, reply) => {
    await createScheduleHandler(request, reply, context, true);
  });

  app.get('/api/schedules', {
    schema: {
      tags: ['Schedules'],
      summary: 'List scheduled tasks',
      querystring: listQuerySchema(),
      response: {
        200: {
          type: 'array',
          items: scheduleResponseSchema()
        }
      }
    }
  }, async (request) => {
    const filters = normalizeListQuery(request.query ?? {});
    const schedules = await context.repository.listSchedules(filters);
    return schedules.map((schedule) => serializeSchedule(schedule));
  });

  app.get('/api/schedules/:id', {
    schema: {
      tags: ['Schedules'],
      summary: 'Get a schedule by id',
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string' }
        }
      },
      response: {
        200: {
          type: 'object',
          additionalProperties: true
        }
      }
    }
  }, async (request) => {
    const { id } = request.params;
    const schedule = await context.repository.getSchedule(id);
    if (!schedule) {
      throw httpError(404, `Schedule not found: ${id}`);
    }

    const runs = await context.repository.getScheduleRuns(id);
    return serializeSchedule(schedule, { runs });
  });

  app.patch('/api/schedules/:id/cancel', {
    schema: {
      tags: ['Schedules'],
      summary: 'Cancel a schedule',
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string' }
        }
      },
      response: {
        200: scheduleResponseSchema()
      }
    }
  }, async (request) => {
    const { id } = request.params;
    const cancelled = await context.repository.cancelSchedule(id);
    if (!cancelled) {
      throw httpError(404, `Schedule not found: ${id}`);
    }

    return serializeSchedule(cancelled);
  });

  app.get('/openapi.json', async () => {
    return app.swagger();
  });
}
