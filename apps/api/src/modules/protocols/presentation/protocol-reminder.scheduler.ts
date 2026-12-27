import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { SendProtocolReminders } from '../application/send-protocol-reminders.use-case';

@Injectable()
export class ProtocolReminderScheduler {
  private readonly logger = new Logger(ProtocolReminderScheduler.name);

  /**
   * Receives the use case that sends the reminders that are due.
   */
  constructor(@Inject(SendProtocolReminders) private readonly reminders: SendProtocolReminders) {}

  /**
   * Sends the reminders every day at 9:00 in São Paulo; what a missed or failed run left goes out on the next one.
   */
  @Cron(CronExpression.EVERY_DAY_AT_9AM, { timeZone: 'America/Sao_Paulo' })
  async run(): Promise<void> {
    try {
      const { sent, failures } = await this.reminders.execute(new Date());
      if (sent > 0) {
        this.logger.log(`protocol reminders sent: ${sent}`);
      }
      for (const { protocolId, error } of failures) {
        this.logger.error(`reminder of protocol ${protocolId} failed: ${(error as Error).message}`);
      }
    } catch (error) {
      this.logger.error(`protocol reminders failed: ${(error as Error).message}`);
    }
  }
}
