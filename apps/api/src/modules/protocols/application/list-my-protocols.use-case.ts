import type { MyProtocol } from '@transcendence/schemas';

import { lastOverdueDate } from '../domain/protocol-deadline';
import type { ProtocolRepository, StoredProtocol } from './ports';

/**
 * Tells whether a protocol is overdue: a 156 one that completed 10 days without a marked answer.
 */
export function withOverdue(protocol: StoredProtocol, now: Date): MyProtocol {
  const overdue =
    protocol.channel === 'sp156' &&
    protocol.answeredAt === null &&
    protocol.registeredAt <= lastOverdueDate(now);
  return { ...protocol, overdue };
}

export class ListMyProtocols {
  /**
   * Receives the store of the protocols and the clock that tells which day it is in São Paulo.
   */
  constructor(
    private readonly protocols: ProtocolRepository,
    private readonly now: () => Date,
  ) {}

  /**
   * Lists the protocols of a user, each telling whether it is overdue.
   */
  async execute(userId: string): Promise<MyProtocol[]> {
    const now = this.now();
    const protocols = await this.protocols.listOf(userId);
    return protocols.map((protocol) => withOverdue(protocol, now));
  }
}
