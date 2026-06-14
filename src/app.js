import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';
import Fastify from 'fastify';

import { loadConfig } from './config.js';
import { createTaskExecutor } from './executor.js';
import { createMailTransport } from './mail.js';
import { createScheduler } from './scheduler.js';
import { createMemoryScheduleRepository } from './repository-memory.js';
import { createPostgresScheduleRepository } from './repositories/postgres.js';
import { registerRoutes } from './routes.js';
import { normalizeScheduleInput } from './domain.js';

export async function buildApp(options = {}) {
  const config = options.config ?? loadConfig(options.env ?? process.env);
  const repository = options.repository ?? createPostgresScheduleRepository({ connectionString: config.databaseUrl });

  if (typeof repository.init === 'function') {
    await repository.init();
  }

  const mailTransport = options.mailTransport ?? createMailTransport(config);
  const executor = options.executor ?? createTaskExecutor({
    dataDir: config.dataDir,
    mailTransport,
    mailFrom: config.mailFrom
  });

  const app = Fastify({
    logger: options.logger ?? true,
    requestIdHeader: 'x-request-id'
  });

  await app.register(cors, {
    origin: true
  });

  if (options.enableDocs !== false) {
    await app.register(swagger, {
      openapi: {
        info: {
          title: 'Schedule Task API',
          description: 'API for creating and executing scheduled tasks.',
          version: '1.0.0'
        }
      }
    });

    await app.register(swaggerUI, {
      routePrefix: '/docs'
    });
  }

  const scheduler = createScheduler({
    repository,
    executor,
    intervalMs: config.schedulerIntervalMs,
    workerId: config.schedulerWorkerId,
    logger: app.log
  });

  if (options.startScheduler !== false) {
    scheduler.start();
  }

  app.decorate('services', {
    config,
    repository,
    executor,
    scheduler,
    mailTransport
  });

  registerRoutes(app, {
    config,
    repository,
    executor,
    scheduler,
    normalizeScheduleInput
  });

  app.addHook('onClose', async () => {
    await scheduler.stop();
    if (typeof repository.close === 'function') {
      await repository.close();
    }
  });

  return app;
}

export {
  createMemoryScheduleRepository
};
