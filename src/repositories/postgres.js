import { randomUUID } from 'node:crypto';

import { createPool, ensureSchema, pingDatabase } from '../db.js';
import { computeNextCronRun } from '../domain.js';
import { httpError } from '../errors.js';

function mapScheduleRow(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    taskType: row.task_type,
    source: row.source,
    payload: row.payload ?? {},
    scheduleAt: row.schedule_at,
    cronExpr: row.cron_expr,
    timezone: row.timezone,
    status: row.status,
    lastRunStatus: row.last_run_status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    retryDelaySeconds: row.retry_delay_seconds,
    nextRunAt: row.next_run_at,
    lastError: row.last_error,
    lockedAt: row.locked_at,
    lockedBy: row.locked_by,
    completedAt: row.completed_at,
    cancelledAt: row.cancelled_at,
    externalRef: row.external_ref,
    lastResult: row.last_result,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapRunRow(row) {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    attemptNumber: row.attempt_number,
    status: row.status,
    result: row.result ?? null,
    error: row.error ?? null,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    createdAt: row.created_at
  };
}

function buildListQuery(filters = {}) {
  const clauses = [];
  const values = [];
  let index = 1;

  if (filters.status) {
    clauses.push(`status = $${index++}`);
    values.push(filters.status);
  }

  if (filters.taskType) {
    clauses.push(`task_type = $${index++}`);
    values.push(filters.taskType);
  }

  if (filters.source) {
    clauses.push(`source = $${index++}`);
    values.push(filters.source);
  }

  let sql = 'SELECT * FROM schedules';
  if (clauses.length > 0) {
    sql += ` WHERE ${clauses.join(' AND ')}`;
  }

  sql += ' ORDER BY created_at DESC';

  if (Number.isInteger(filters.limit) && filters.limit > 0) {
    sql += ` LIMIT $${index++}`;
    values.push(filters.limit);
  }

  if (Number.isInteger(filters.offset) && filters.offset > 0) {
    sql += ` OFFSET $${index++}`;
    values.push(filters.offset);
  }

  return { sql, values };
}

function buildNextState(stored, outcome, finishedAt) {
  const finished = finishedAt instanceof Date ? finishedAt : new Date(finishedAt);
  const isRecurring = Boolean(stored.cronExpr);
  const hasRetryBudget = stored.attempts < stored.maxAttempts;

  const nextState = {
    status: stored.status,
    lastRunStatus: outcome.status,
    lastError: outcome.status === 'failed' ? outcome.error : null,
    lastResult: outcome.status === 'success' ? outcome.result ?? null : null,
    attempts: stored.attempts,
    nextRunAt: stored.nextRunAt,
    completedAt: stored.completedAt,
    lockedAt: null,
    lockedBy: null,
    updatedAt: finished
  };

  if (outcome.status === 'success') {
    nextState.attempts = 0;
    nextState.lastError = null;

    if (isRecurring) {
      nextState.status = 'pending';
      nextState.nextRunAt = computeNextCronRun(stored.cronExpr, finished);
    } else {
      nextState.status = 'success';
      nextState.nextRunAt = null;
      nextState.completedAt = finished;
    }
  } else if (hasRetryBudget) {
    nextState.status = 'retrying';
    nextState.nextRunAt = new Date(finished.getTime() + stored.retryDelaySeconds * 1000);
  } else if (isRecurring) {
    nextState.status = 'pending';
    nextState.nextRunAt = computeNextCronRun(stored.cronExpr, finished);
    nextState.attempts = 0;
  } else {
    nextState.status = 'failed';
    nextState.nextRunAt = null;
    nextState.completedAt = finished;
  }

  return nextState;
}

export function createPostgresScheduleRepository(options = {}) {
  const pool = options.pool ?? createPool(options.connectionString);
  const ownsPool = !options.pool;

  return {
    async init() {
      await ensureSchema(pool);
    },
    async ping() {
      return pingDatabase(pool);
    },
    async close() {
      if (ownsPool) {
        await pool.end();
      }
    },
    async createSchedule(input) {
      const id = input.id ?? randomUUID();
      const createdAt = input.createdAt ?? new Date();
      const scheduleAt = input.scheduleAt ?? null;
      const cronExpr = input.cronExpr ?? null;
      const nextRunAt = input.nextRunAt ?? scheduleAt ?? createdAt;

      const { rows } = await pool.query(
        `
          INSERT INTO schedules (
            id, title, description, task_type, source, payload, schedule_at, cron_expr,
            timezone, status, last_run_status, attempts, max_attempts, retry_delay_seconds,
            next_run_at, last_error, locked_at, locked_by, completed_at, cancelled_at,
            external_ref, last_result, created_at, updated_at
          )
          VALUES (
            $1, $2, $3, $4, $5, $6::jsonb, $7, $8,
            $9, 'pending', NULL, 0, $10, $11,
            $12, NULL, NULL, NULL, NULL, NULL,
            $13, NULL, $14, $14
          )
          RETURNING *
        `,
        [
          id,
          input.title,
          input.description ?? null,
          input.taskType,
          input.source ?? 'manual',
          JSON.stringify(input.payload ?? {}),
          scheduleAt,
          cronExpr,
          input.timezone ?? 'UTC',
          input.maxAttempts ?? 3,
          input.retryDelaySeconds ?? 30,
          nextRunAt,
          input.externalRef ?? null,
          createdAt
        ]
      );

      return mapScheduleRow(rows[0]);
    },
    async listSchedules(filters = {}) {
      const { sql, values } = buildListQuery(filters);
      const { rows } = await pool.query(sql, values);
      return rows.map(mapScheduleRow);
    },
    async getSchedule(id) {
      const { rows } = await pool.query('SELECT * FROM schedules WHERE id = $1', [id]);
      return rows[0] ? mapScheduleRow(rows[0]) : null;
    },
    async getScheduleRuns(id, limit = 20) {
      const { rows } = await pool.query(
        `
          SELECT *
          FROM schedule_runs
          WHERE schedule_id = $1
          ORDER BY created_at ASC
          LIMIT $2
        `,
        [id, limit]
      );
      return rows.map(mapRunRow);
    },
    async cancelSchedule(id) {
      const { rows: updatedRows } = await pool.query(
        `
          UPDATE schedules
          SET status = 'cancelled',
              cancelled_at = now(),
              next_run_at = NULL,
              locked_at = NULL,
              locked_by = NULL,
              updated_at = now()
          WHERE id = $1
            AND status NOT IN ('success', 'failed', 'cancelled')
          RETURNING *
        `,
        [id]
      );

      if (updatedRows[0]) {
        return mapScheduleRow(updatedRows[0]);
      }

      const { rows } = await pool.query('SELECT * FROM schedules WHERE id = $1', [id]);
      return rows[0] ? mapScheduleRow(rows[0]) : null;
    },
    async claimDueSchedule(now = new Date(), workerId = 'worker') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const { rows: dueRows } = await client.query(
          `
            SELECT id
            FROM schedules
            WHERE status IN ('pending', 'retrying')
              AND cancelled_at IS NULL
              AND next_run_at IS NOT NULL
              AND next_run_at <= $1
            ORDER BY next_run_at ASC, created_at ASC
            FOR UPDATE SKIP LOCKED
            LIMIT 1
          `,
          [now]
        );

        if (!dueRows[0]) {
          await client.query('COMMIT');
          return null;
        }

        const { rows: updatedRows } = await client.query(
          `
            UPDATE schedules
            SET status = 'running',
                attempts = attempts + 1,
                locked_at = $2,
                locked_by = $3,
                updated_at = $2
            WHERE id = $1
            RETURNING *
          `,
          [dueRows[0].id, now, workerId]
        );

        await client.query('COMMIT');
        return mapScheduleRow(updatedRows[0]);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    async completeScheduleRun({ schedule, outcome, finishedAt = new Date() }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const { rows: currentRows } = await client.query(
          'SELECT * FROM schedules WHERE id = $1 FOR UPDATE',
          [schedule.id]
        );

        if (!currentRows[0]) {
          throw httpError(404, `Schedule not found: ${schedule.id}`);
        }

        const stored = mapScheduleRow(currentRows[0]);
        const nextState = buildNextState(stored, outcome, finishedAt);
        const runId = randomUUID();
        const startedAt = stored.lockedAt ?? finishedAt;

        const { rows: runRows } = await client.query(
          `
            INSERT INTO schedule_runs (
              id, schedule_id, attempt_number, status, result, error,
              started_at, finished_at, created_at
            )
            VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
            RETURNING *
          `,
          [
            runId,
            stored.id,
            stored.attempts,
            outcome.status,
            outcome.result ? JSON.stringify(outcome.result) : null,
            outcome.error ?? null,
            startedAt,
            finishedAt,
            finishedAt
          ]
        );

        const { rows: updatedRows } = await client.query(
          `
            UPDATE schedules
            SET status = $2,
                last_run_status = $3,
                attempts = $4,
                max_attempts = $5,
                retry_delay_seconds = $6,
                next_run_at = $7,
                last_error = $8,
                last_result = $9::jsonb,
                locked_at = NULL,
                locked_by = NULL,
                completed_at = $10,
                updated_at = $11
            WHERE id = $1
            RETURNING *
          `,
          [
            stored.id,
            nextState.status,
            nextState.lastRunStatus,
            nextState.attempts,
            stored.maxAttempts,
            stored.retryDelaySeconds,
            nextState.nextRunAt,
            nextState.lastError,
            nextState.lastResult ? JSON.stringify(nextState.lastResult) : null,
            nextState.completedAt,
            nextState.updatedAt
          ]
        );

        await client.query('COMMIT');

        return {
          schedule: mapScheduleRow(updatedRows[0]),
          run: mapRunRow(runRows[0])
        };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
  };
}
