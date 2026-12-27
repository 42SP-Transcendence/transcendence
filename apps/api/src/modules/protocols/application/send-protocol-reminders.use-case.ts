import { lastOverdueDate } from '../domain/protocol-deadline';
import type { ProtocolRepository, ReminderSender } from './ports';

export type ReminderReport = {
  sent: number;
  failures: { protocolId: string; error: unknown }[];
};

export class SendProtocolReminders {
  /**
   * Receives the store of the protocols and the channel that reaches the person.
   */
  constructor(
    private readonly protocols: ProtocolRepository,
    private readonly sender: ReminderSender,
  ) {}

  /**
   * Reminds the owner of each 156 protocol that completed 10 days without an answer. Each reminder is claimed before it is sent, so two runs never send the same one; a failed one is released for the next run and does not stop the others.
   */
  async execute(now: Date): Promise<ReminderReport> {
    const report: ReminderReport = { sent: 0, failures: [] };
    for (const reminder of await this.protocols.listDueReminders(lastOverdueDate(now))) {
      try {
        if (await this.protocols.claimReminder(reminder.id, now)) {
          await this.deliver(reminder);
          report.sent += 1;
        }
      } catch (error) {
        report.failures.push({ protocolId: reminder.id, error });
      }
    }
    return report;
  }

  /**
   * Sends a claimed reminder, releasing the claim when the sending fails.
   */
  private async deliver(reminder: Parameters<ReminderSender['send']>[0]): Promise<void> {
    try {
      await this.sender.send(reminder);
    } catch (error) {
      await this.protocols.releaseReminder(reminder.id);
      throw error;
    }
  }
}
