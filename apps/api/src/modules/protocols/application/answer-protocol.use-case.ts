import { OperatingDay } from '@transcendence/core';
import type { MyProtocol } from '@transcendence/schemas';

import { AnswerDateError } from '../domain/answer-date.error';
import { ProtocolNotFoundError } from '../domain/protocol-not-found.error';
import { withOverdue } from './list-my-protocols.use-case';
import type { ProtocolRepository } from './ports';

export class AnswerProtocol {
  /**
   * Receives the store of the protocols and the clock that tells which day it is in São Paulo.
   */
  constructor(
    private readonly protocols: ProtocolRepository,
    private readonly now: () => Date,
  ) {}

  /**
   * Marks a protocol of the user as answered on a date from its registration up to today; marking it again replaces the date.
   */
  async execute(userId: string, protocolId: string, answeredAt: string): Promise<MyProtocol> {
    const now = this.now();
    const protocol = await this.protocols.findOf(userId, protocolId);
    if (!protocol) {
      throw new ProtocolNotFoundError();
    }
    if (answeredAt > OperatingDay.containing(now).toString()) {
      throw new AnswerDateError('answered_in_future');
    }
    if (answeredAt < protocol.registeredAt) {
      throw new AnswerDateError('answered_before_registration');
    }
    await this.protocols.saveAnswer(protocolId, answeredAt);
    return withOverdue({ ...protocol, answeredAt }, now);
  }
}
