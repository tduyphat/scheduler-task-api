import { Pool } from 'pg';

import { SCHEDULE_STATUSES, TASK_TYPES } from './domain.js';

function quoteList(values) {
  return values.map((value) => `'${value}'`).join(', ');
}

export function createPool(connectionString) {
  return new Pool({
    connectionString,
    max: 10
  });
}

export async function ensureSchema(pool) {
  const taskTypes = quoteList(TASK_TYPES);
  const statuses = quoteList(SCHEDULE_STATUSES);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schedules (
      id uuid PRIMARY KEY,
      title text NOT NULL,
      description text NULL,
      task_type text NOT NULL CHECK (task_type IN (${taskTypes})),
      source text NOT NULL CHECK (source IN ('manual', 'external')),
      payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      schedule_at timestamptz NULL,
      cron_expr text NULL,
      timezone text NOT NULL DEFAULT 'UTC',
      status text NOT NULL CHECK (status IN (${statuses})),
      last_run_status text NULL CHECK (last_run_status IN ('success', 'failed')),
      attempts integer NOT NULL DEFAULT 0,
      max_attempts integer NOT NULL DEFAULT 3,
      retry_delay_seconds integer NOT NULL DEFAULT 30,
      next_run_at timestamptz NULL,
      last_error text NULL,
      locked_at timestamptz NULL,
      locked_by text NULL,
      completed_at timestamptz NULL,
      cancelled_at timestamptz NULL,
      external_ref text NULL,
      last_result jsonb NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS schedule_runs (
      id uuid PRIMARY KEY,
      schedule_id uuid NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
      attempt_number integer NOT NULL,
      status text NOT NULL CHECK (status IN ('success', 'failed')),
      result jsonb NULL,
      error text NULL,
      started_at timestamptz NOT NULL,
      finished_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS schedules_due_idx
      ON schedules (status, next_run_at, created_at);

    CREATE INDEX IF NOT EXISTS schedules_source_idx
      ON schedules (source, created_at DESC);

    CREATE INDEX IF NOT EXISTS schedule_runs_schedule_created_idx
      ON schedule_runs (schedule_id, created_at ASC);
  `);
}

export async function pingDatabase(pool) {
  await pool.query('SELECT 1');
  return true;
}
