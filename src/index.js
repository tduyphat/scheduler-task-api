import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const app = await buildApp({ config });

async function shutdown(signal) {
  app.log.info({ signal }, 'Shutting down');
  await app.close();
}

process.on('SIGINT', () => {
  void shutdown('SIGINT').finally(() => process.exit(0));
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM').finally(() => process.exit(0));
});

try {
  await app.listen({
    host: config.host,
    port: config.port
  });

  app.log.info({
    docsUrl: `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}/docs`
  }, 'Schedule task API is running');
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
