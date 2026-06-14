import { errorMessage } from './errors.js';

export function createScheduler(options = {}) {
  const repository = options.repository;
  const executor = options.executor;
  const logger = options.logger ?? console;
  const workerId = options.workerId ?? `worker-${process.pid}`;
  const intervalMs = options.intervalMs ?? 5000;

  let timer = null;
  let running = false;
  let stopping = false;
  let lastTickAt = null;
  let lastError = null;

  async function handleSchedule(schedule) {
    try {
      const result = await executor.execute(schedule);
      await repository.completeScheduleRun({
        schedule,
        outcome: {
          status: 'success',
          result
        },
        finishedAt: new Date()
      });
      logger.info?.({ scheduleId: schedule.id, taskType: schedule.taskType }, 'Schedule completed successfully');
    } catch (error) {
      const finishedAt = new Date();
      const message = errorMessage(error);
      await repository.completeScheduleRun({
        schedule,
        outcome: {
          status: 'failed',
          error: message
        },
        finishedAt
      });
      logger.error?.({ scheduleId: schedule.id, error: message }, 'Schedule execution failed');
    }
  }

  async function runOnce() {
    if (running) {
      return;
    }

    running = true;
    lastTickAt = new Date();

    try {
      while (!stopping) {
        const claimed = await repository.claimDueSchedule(new Date(), workerId);
        if (!claimed) {
          break;
        }

        await handleSchedule(claimed);
      }
    } catch (error) {
      lastError = error;
      logger.error?.({ error: errorMessage(error) }, 'Scheduler tick failed');
    } finally {
      running = false;
    }
  }

  function start() {
    if (timer) {
      return;
    }

    stopping = false;
    void runOnce();
    timer = setInterval(() => {
      void runOnce();
    }, intervalMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  async function stop() {
    stopping = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    runOnce,
    getStatus() {
      return {
        running: Boolean(timer),
        busy: running,
        workerId,
        intervalMs,
        lastTickAt,
        lastError: lastError ? errorMessage(lastError) : null
      };
    }
  };
}
