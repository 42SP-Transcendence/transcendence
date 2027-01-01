import type { DueReminder, ProtocolRepository, StoredProtocol } from '../application/ports';

export const PROTOCOL_ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e71';

export type FakeProtocol = StoredProtocol & {
  userId: string;
  email: string;
  reminderSentAt: Date | null;
};

/**
 * Builds a 156 protocol of ana registered on 16/12/2026, without an answer or a reminder.
 */
export function protocol(overrides: Partial<FakeProtocol> = {}): FakeProtocol {
  return {
    id: PROTOCOL_ID,
    waitReportId: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e61',
    channel: 'sp156',
    protocolNumber: '2026-0012345',
    registeredAt: '2026-12-16',
    answeredAt: null,
    userId: 'ana',
    email: 'ana@exemplo.com',
    reminderSentAt: null,
    ...overrides,
  };
}

/**
 * Returns only the fields that the repository gives of a protocol.
 */
function storedOf(kept: FakeProtocol): StoredProtocol {
  const { id, waitReportId, channel, protocolNumber, registeredAt, answeredAt } = kept;
  return { id, waitReportId, channel, protocolNumber, registeredAt, answeredAt };
}

export class FakeProtocolRepository implements ProtocolRepository {
  /**
   * Starts with the protocols given.
   */
  constructor(readonly protocols: FakeProtocol[] = [protocol()]) {}

  /**
   * Returns the protocols of the user.
   */
  async listOf(userId: string): Promise<StoredProtocol[]> {
    return this.protocols.filter((kept) => kept.userId === userId).map(storedOf);
  }

  /**
   * Returns the protocol when it belongs to the user.
   */
  async findOf(userId: string, protocolId: string): Promise<StoredProtocol | null> {
    return (await this.listOf(userId)).find(({ id }) => id === protocolId) ?? null;
  }

  /**
   * Keeps the date of the answer.
   */
  async saveAnswer(protocolId: string, answeredAt: string): Promise<void> {
    this.change(protocolId, { answeredAt });
  }

  /**
   * Returns the 156 protocols registered until the date, without an answer or a reminder.
   */
  async listDueReminders(registeredUntil: string): Promise<DueReminder[]> {
    return this.protocols
      .filter(
        (kept) =>
          kept.channel === 'sp156' &&
          kept.registeredAt <= registeredUntil &&
          !kept.answeredAt &&
          !kept.reminderSentAt,
      )
      .map(({ id, email, protocolNumber, registeredAt }) => ({
        id,
        email,
        protocolNumber,
        registeredAt,
      }));
  }

  /**
   * Marks the reminder as sent unless it already was or the protocol was answered.
   */
  async claimReminder(protocolId: string, at: Date): Promise<boolean> {
    const kept = this.protocols.find(({ id }) => id === protocolId);
    if (!kept || kept.reminderSentAt || kept.answeredAt) {
      return false;
    }
    kept.reminderSentAt = at;
    return true;
  }

  /**
   * Clears the mark of the reminder.
   */
  async releaseReminder(protocolId: string): Promise<void> {
    this.change(protocolId, { reminderSentAt: null });
  }

  /**
   * Changes fields of the protocol with the id.
   */
  private change(protocolId: string, fields: Partial<FakeProtocol>): void {
    Object.assign(this.protocols.find(({ id }) => id === protocolId) ?? {}, fields);
  }
}
