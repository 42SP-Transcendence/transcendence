import {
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
import type { AuthUser } from '@transcendence/schemas';

import { CurrentUser } from '../../auth/presentation/current-user.decorator';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { GenerateDossier } from '../application/generate-dossier.use-case';
import type { DossierSnapshot } from '../application/ports';
import { CollectionNotAvailableError } from '../domain/collection-not-available.error';
import { WaitReportNotFoundError } from '../domain/wait-report-not-found.error';

export type DossierResponse = DossierSnapshot & {
  id: string;
  waitReportId: string;
  createdAt: string;
  created: boolean;
};

@Controller('wait-reports')
@UseGuards(SessionGuard)
export class DossiersController {
  /**
   * Receives the use case that builds or returns the dossier of a wait.
   */
  constructor(@Inject(GenerateDossier) private readonly generateDossier: GenerateDossier) {}

  /**
   * Returns the dossier of the current user's wait, building it on the first call, with created false when it already existed; answers 404 wait_report_not_found for an unknown id or another user's wait, and 409 collection_not_found, collection_not_finished, assessment_pending or stop_not_on_line when it cannot be built from the collection yet or at all.
   */
  @Post(':id/dossier')
  @HttpCode(200)
  async generate(
    @CurrentUser() user: AuthUser,
    @Param(
      'id',
      new ParseUUIDPipe({
        exceptionFactory: () => new NotFoundException({ message: 'wait_report_not_found' }),
      }),
    )
    waitReportId: string,
  ): Promise<DossierResponse> {
    try {
      const { snapshot, createdAt, ...dossier } = await this.generateDossier.execute(
        user.id,
        waitReportId,
      );
      return { ...snapshot, ...dossier, createdAt: createdAt.toISOString() };
    } catch (error) {
      if (error instanceof WaitReportNotFoundError) {
        throw new NotFoundException({ message: 'wait_report_not_found' });
      }
      if (error instanceof CollectionNotAvailableError) {
        throw new ConflictException({ message: error.reason });
      }
      throw error;
    }
  }
}
