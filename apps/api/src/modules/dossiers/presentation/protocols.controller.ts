import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  type AuthUser,
  type ComplaintProtocol,
  newComplaintProtocolSchema,
} from '@transcendence/schemas';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { CurrentUser } from '../../auth/presentation/current-user.decorator';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { RegisterProtocol } from '../application/register-protocol.use-case';
import { DossierNotFoundError } from '../domain/dossier-not-found.error';
import { ProtocolDateError } from '../domain/protocol-date.error';
import { ProtocolTakenError } from '../domain/protocol-taken.error';
import { WaitReportNotFoundError } from '../domain/wait-report-not-found.error';

class NewComplaintProtocolDto extends createZodDto(newComplaintProtocolSchema) {}

@Controller('wait-reports')
@UseGuards(SessionGuard)
export class ProtocolsController {
  /**
   * Receives the use case that registers the protocol of a dossier.
   */
  constructor(@Inject(RegisterProtocol) private readonly registerProtocol: RegisterProtocol) {}

  /**
   * Registers the 156 or LAI protocol number that the current user got for the dossier of their wait, with created false when it was already there; answers 400 with the invalid fields, registered_in_future or registered_before_wait, 404 wait_report_not_found or dossier_not_found, and 409 protocol_already_registered when the number belongs to another dossier.
   */
  @Post(':id/dossier/protocols')
  @HttpCode(200)
  async register(
    @CurrentUser() user: AuthUser,
    @Param(
      'id',
      new ParseUUIDPipe({
        exceptionFactory: () => new NotFoundException({ message: 'wait_report_not_found' }),
      }),
    )
    waitReportId: string,
    @Body() body: NewComplaintProtocolDto,
  ): Promise<ComplaintProtocol> {
    try {
      return await this.registerProtocol.execute(user.id, waitReportId, body);
    } catch (error) {
      if (error instanceof WaitReportNotFoundError || error instanceof DossierNotFoundError) {
        throw new NotFoundException({ message: error.message });
      }
      if (error instanceof ProtocolDateError) {
        throw new BadRequestException({ message: error.reason });
      }
      if (error instanceof ProtocolTakenError) {
        throw new ConflictException({ message: 'protocol_already_registered' });
      }
      throw error;
    }
  }
}
