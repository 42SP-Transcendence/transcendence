import { ConsoleLogger, Logger, type LoggerService } from '@nestjs/common';

import type { AssessFinishedCollections } from '../application/assess-finished-collections.use-case';
import { AssessmentScheduler } from './assessment.scheduler';

/**
 * Routes Nest logs to two lists while the callback runs, then restores the default console logger.
 */
async function captureLogs(
  run: () => Promise<void>,
): Promise<{ logs: string[]; errors: string[] }> {
  const logs: string[] = [];
  const errors: string[] = [];
  const capture: LoggerService = {
    log: (message: string) => {
      logs.push(message);
    },
    error: (message: string) => {
      errors.push(message);
    },
    warn: () => undefined,
  };
  Logger.overrideLogger(capture);
  try {
    await run();
  } finally {
    Logger.overrideLogger(new ConsoleLogger());
  }
  return { logs, errors };
}

describe('AssessmentScheduler', () => {
  it('logs how many bands each assessed collection stored', async () => {
    const assess = {
      execute: () => Promise.resolve([{ jobId: 'job-1', saved: 18 }]),
    } as unknown as AssessFinishedCollections;

    await expect(captureLogs(() => new AssessmentScheduler(assess).run())).resolves.toEqual({
      logs: ['collection job-1: stored 18 band assessment(s)'],
      errors: [],
    });
  });

  it('survives a failed run so the next one can try again', async () => {
    const assess = {
      execute: () => Promise.reject(new Error('database is down')),
    } as unknown as AssessFinishedCollections;

    await expect(captureLogs(() => new AssessmentScheduler(assess).run())).resolves.toEqual({
      logs: [],
      errors: ['band assessment failed: database is down'],
    });
  });
});
