import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { PRISMA } from '../../database/database.module';
import { MailModule } from '../../mail/mail.module';
import { MailService } from '../../mail/mail.service';
import { AuthModule } from '../auth/auth.module';
import { AnswerProtocol } from './application/answer-protocol.use-case';
import { ListMyProtocols } from './application/list-my-protocols.use-case';
import { PROTOCOL_REPOSITORY, type ProtocolRepository } from './application/ports';
import { SendProtocolReminders } from './application/send-protocol-reminders.use-case';
import { MailReminderSender } from './infrastructure/mail-reminder.sender';
import { PrismaProtocolRepository } from './infrastructure/prisma-protocol.repository';
import { MyProtocolsController } from './presentation/my-protocols.controller';
import { ProtocolReminderScheduler } from './presentation/protocol-reminder.scheduler';

@Module({
  imports: [AuthModule, MailModule],
  controllers: [MyProtocolsController],
  providers: [
    {
      provide: PROTOCOL_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaProtocolRepository(prisma),
      inject: [PRISMA],
    },
    {
      provide: ListMyProtocols,
      useFactory: (protocols: ProtocolRepository) =>
        new ListMyProtocols(protocols, () => new Date()),
      inject: [PROTOCOL_REPOSITORY],
    },
    {
      provide: AnswerProtocol,
      useFactory: (protocols: ProtocolRepository) =>
        new AnswerProtocol(protocols, () => new Date()),
      inject: [PROTOCOL_REPOSITORY],
    },
    {
      provide: SendProtocolReminders,
      useFactory: (protocols: ProtocolRepository, mail: MailService) =>
        new SendProtocolReminders(protocols, new MailReminderSender(mail)),
      inject: [PROTOCOL_REPOSITORY, MailService],
    },
    ProtocolReminderScheduler,
  ],
})
export class ProtocolsModule {}
