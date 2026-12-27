import type { MyProtocol } from '@transcendence/schemas';

export type StoredProtocol = Omit<MyProtocol, 'overdue'>;

export type DueReminder = {
  id: string;
  email: string;
  protocolNumber: string;
  registeredAt: string;
};

export interface ProtocolRepository {
  listOf(userId: string): Promise<StoredProtocol[]>;
  findOf(userId: string, protocolId: string): Promise<StoredProtocol | null>;
  saveAnswer(protocolId: string, answeredAt: string): Promise<void>;
  listDueReminders(registeredUntil: string): Promise<DueReminder[]>;
  claimReminder(protocolId: string, at: Date): Promise<boolean>;
  releaseReminder(protocolId: string): Promise<void>;
}

export interface ReminderSender {
  send(reminder: DueReminder): Promise<void>;
}

export const PROTOCOL_REPOSITORY = Symbol('PROTOCOL_REPOSITORY');
