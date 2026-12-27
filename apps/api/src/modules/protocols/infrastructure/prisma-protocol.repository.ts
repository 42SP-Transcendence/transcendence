import type { PrismaClient } from '@transcendence/database';

import type { DueReminder, ProtocolRepository, StoredProtocol } from '../application/ports';

const PROTOCOL_FIELDS = {
  id: true,
  channel: true,
  protocolNumber: true,
  registeredAt: true,
  answeredAt: true,
  dossier: { select: { waitReportId: true } },
} as const;

/**
 * Returns the instant Prisma stores for a calendar date in the YYYY-MM-DD form.
 */
function toDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/**
 * Returns the YYYY-MM-DD form of a calendar date read by Prisma.
 */
function toDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Reads a protocol row with its dates as calendar days.
 */
function storedOf(row: {
  id: string;
  channel: StoredProtocol['channel'];
  protocolNumber: string;
  registeredAt: Date;
  answeredAt: Date | null;
  dossier: { waitReportId: string };
}): StoredProtocol {
  return {
    id: row.id,
    waitReportId: row.dossier.waitReportId,
    channel: row.channel,
    protocolNumber: row.protocolNumber,
    registeredAt: toDay(row.registeredAt),
    answeredAt: row.answeredAt && toDay(row.answeredAt),
  };
}

export class PrismaProtocolRepository implements ProtocolRepository {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Reads the protocols of the dossiers of a user, the latest registered first.
   */
  async listOf(userId: string): Promise<StoredProtocol[]> {
    const rows = await this.prisma.complaintProtocol.findMany({
      where: { dossier: { waitReport: { userId } } },
      select: PROTOCOL_FIELDS,
      orderBy: [{ registeredAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(storedOf);
  }

  /**
   * Reads a protocol when it belongs to the user.
   */
  async findOf(userId: string, protocolId: string): Promise<StoredProtocol | null> {
    const row = await this.prisma.complaintProtocol.findFirst({
      where: { id: protocolId, dossier: { waitReport: { userId } } },
      select: PROTOCOL_FIELDS,
    });
    return row && storedOf(row);
  }

  /**
   * Stores the date of the answer to a protocol.
   */
  async saveAnswer(protocolId: string, answeredAt: string): Promise<void> {
    await this.prisma.complaintProtocol.update({
      where: { id: protocolId },
      data: { answeredAt: toDate(answeredAt) },
      select: { id: true },
    });
  }

  /**
   * Reads the 156 protocols registered until a date, without an answer or a reminder, whose owner has an active account.
   */
  async listDueReminders(registeredUntil: string): Promise<DueReminder[]> {
    const rows = await this.prisma.complaintProtocol.findMany({
      where: {
        channel: 'sp156',
        registeredAt: { lte: toDate(registeredUntil) },
        answeredAt: null,
        reminderSentAt: null,
        dossier: { waitReport: { user: { suspendedAt: null, deletedAt: null } } },
      },
      select: {
        id: true,
        protocolNumber: true,
        registeredAt: true,
        dossier: { select: { waitReport: { select: { user: { select: { email: true } } } } } },
      },
      orderBy: { registeredAt: 'asc' },
    });
    return rows.map(({ id, protocolNumber, registeredAt, dossier }) => ({
      id,
      email: dossier.waitReport.user.email,
      protocolNumber,
      registeredAt: toDay(registeredAt),
    }));
  }

  /**
   * Marks the reminder as sent in a single write, returning false when it was already sent or the protocol was answered meanwhile.
   */
  async claimReminder(protocolId: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.complaintProtocol.updateMany({
      where: { id: protocolId, reminderSentAt: null, answeredAt: null },
      data: { reminderSentAt: at },
    });
    return count === 1;
  }

  /**
   * Clears the mark of a reminder that could not be sent.
   */
  async releaseReminder(protocolId: string): Promise<void> {
    await this.prisma.complaintProtocol.updateMany({
      where: { id: protocolId },
      data: { reminderSentAt: null },
    });
  }
}
