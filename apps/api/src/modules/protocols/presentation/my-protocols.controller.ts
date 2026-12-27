import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { type AuthUser, type MyProtocol, protocolAnswerSchema } from '@transcendence/schemas';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { CurrentUser } from '../../auth/presentation/current-user.decorator';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { AnswerProtocol } from '../application/answer-protocol.use-case';
import { ListMyProtocols } from '../application/list-my-protocols.use-case';
import { AnswerDateError } from '../domain/answer-date.error';
import { ProtocolNotFoundError } from '../domain/protocol-not-found.error';

class ProtocolAnswerDto extends createZodDto(protocolAnswerSchema) {}

@Controller('protocols')
@UseGuards(SessionGuard)
export class MyProtocolsController {
  /**
   * Receives the use cases that list the protocols and mark one as answered.
   */
  constructor(
    @Inject(ListMyProtocols) private readonly listMyProtocols: ListMyProtocols,
    @Inject(AnswerProtocol) private readonly answerProtocol: AnswerProtocol,
  ) {}

  /**
   * Lists the protocols of the current user, the latest registered first, with overdue true on the 156 ones that completed 10 days without an answer.
   */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<MyProtocol[]> {
    return this.listMyProtocols.execute(user.id);
  }

  /**
   * Marks a protocol of the current user as answered on a date, replacing the one marked before; answers 400 with the invalid field, answered_in_future or answered_before_registration, and 404 protocol_not_found.
   */
  @Put(':id/answer')
  async answer(
    @CurrentUser() user: AuthUser,
    @Param(
      'id',
      new ParseUUIDPipe({
        exceptionFactory: () => new NotFoundException({ message: 'protocol_not_found' }),
      }),
    )
    protocolId: string,
    @Body() body: ProtocolAnswerDto,
  ): Promise<MyProtocol> {
    try {
      return await this.answerProtocol.execute(user.id, protocolId, body.answeredAt);
    } catch (error) {
      if (error instanceof ProtocolNotFoundError) {
        throw new NotFoundException({ message: error.message });
      }
      if (error instanceof AnswerDateError) {
        throw new BadRequestException({ message: error.reason });
      }
      throw error;
    }
  }
}
