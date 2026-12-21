import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { type AuthUser, waitReportSchema } from '@transcendence/schemas';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { CurrentUser } from '../../auth/presentation/current-user.decorator';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { ReportWait } from '../application/report-wait.use-case';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { StopNotOnLineError } from '../domain/stop-not-on-line.error';

class WaitReportDto extends createZodDto(waitReportSchema) {}

export type WaitReportResponse = {
  id: string;
  lineVariantId: string;
  stopId: string;
  startedAt: string;
  endedAt: string;
  outcome: 'boarded' | 'gave_up';
  createdAt: string;
};

@Controller('wait-reports')
@UseGuards(SessionGuard)
export class WaitReportsController {
  /**
   * Receives the use case that stores a reported wait.
   */
  constructor(@Inject(ReportWait) private readonly reportWait: ReportWait) {}

  /**
   * Stores the current user's wait and returns it with its id, the base of its dossier; answers 400 with the invalid fields, 404 line_variant_not_found, or 409 stop_not_on_line.
   */
  @Post()
  @HttpCode(201)
  async report(
    @CurrentUser() user: AuthUser,
    @Body() body: WaitReportDto,
  ): Promise<WaitReportResponse> {
    try {
      const stored = await this.reportWait.execute(user.id, body);
      return {
        ...stored,
        startedAt: stored.startedAt.toISOString(),
        endedAt: stored.endedAt.toISOString(),
        createdAt: stored.createdAt.toISOString(),
      };
    } catch (error) {
      if (error instanceof LineVariantNotFoundError) {
        throw new NotFoundException({ message: 'line_variant_not_found' });
      }
      if (error instanceof StopNotOnLineError) {
        throw new ConflictException({ message: 'stop_not_on_line' });
      }
      throw error;
    }
  }
}
