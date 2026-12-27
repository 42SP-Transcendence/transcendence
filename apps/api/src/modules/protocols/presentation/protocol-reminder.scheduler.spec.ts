import { Logger } from '@nestjs/common';

import type {
  ReminderReport,
  SendProtocolReminders,
} from '../application/send-protocol-reminders.use-case';
import { ProtocolReminderScheduler } from './protocol-reminder.scheduler';

/**
 * Runs the scheduler once over a use case double and returns the errors it logged.
 */
async function errorsOf(execute: () => Promise<ReminderReport>): Promise<string[]> {
  const errors: string[] = [];
  const scheduler = new ProtocolReminderScheduler({ execute } as unknown as SendProtocolReminders);
  Logger.overrideLogger({
    log: () => undefined,
    warn: () => undefined,
    error: (message: string) => errors.push(message),
  });
  try {
    await scheduler.run();
  } finally {
    Logger.overrideLogger(false);
  }
  return errors;
}

describe('ProtocolReminderScheduler', () => {
  it('logs each failure by protocol, without the email of the person', async () => {
    await expect(
      errorsOf(async () => ({
        sent: 1,
        failures: [{ protocolId: 'protocol-1', error: new Error('connection refused') }],
      })),
    ).resolves.toEqual(['reminder of protocol protocol-1 failed: connection refused']);
  });

  it('survives a run that could not read the protocols', async () => {
    await expect(errorsOf(() => Promise.reject(new Error('database down')))).resolves.toEqual([
      'protocol reminders failed: database down',
    ]);
  });
});
