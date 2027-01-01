import type { MailService } from '../../../mail/mail.service';
import { protocolReminderEmail } from '../../../mail/protocol-reminder';
import type { DueReminder, ReminderSender } from '../application/ports';

export class MailReminderSender implements ReminderSender {
  /**
   * Receives the service that sends the emails.
   */
  constructor(private readonly mail: Pick<MailService, 'send'>) {}

  /**
   * Emails the reminder to the owner of the protocol.
   */
  async send(reminder: DueReminder): Promise<void> {
    const { subject, text } = protocolReminderEmail(reminder);
    await this.mail.send(reminder.email, subject, text);
  }
}
