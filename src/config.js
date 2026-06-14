import path from 'node:path';

function toInt(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBool(value, fallback = false) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

export function loadConfig(env = process.env) {
  const dataDir = env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.resolve(process.cwd(), 'data');

  return {
    nodeEnv: env.NODE_ENV ?? 'development',
    host: env.HOST ?? '0.0.0.0',
    port: toInt(env.PORT, 3000),
    databaseUrl: env.DATABASE_URL ?? 'postgres://schedule:schedule@localhost:5432/schedule_app',
    dataDir,
    schedulerIntervalMs: toInt(env.SCHEDULER_INTERVAL_MS, 5000),
    schedulerWorkerId: env.SCHEDULER_WORKER_ID ?? `worker-${process.pid}`,
    defaultMaxAttempts: toInt(env.DEFAULT_MAX_ATTEMPTS, 3),
    defaultRetryDelaySeconds: toInt(env.DEFAULT_RETRY_DELAY_SECONDS, 30),
    mailFrom: env.MAIL_FROM ?? 'noreply@example.com',
    smtp: {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ? toInt(env.SMTP_PORT, 587) : undefined,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      secure: toBool(env.SMTP_SECURE, false)
    }
  };
}
