import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  lineSearchQuerySchema,
  type LineSearchResult,
  type VariantSchedule,
  variantScheduleQuerySchema,
} from '@transcendence/schemas';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { GetVariantSchedule } from '../application/get-variant-schedule.use-case';
import { SearchLines } from '../application/search-lines.use-case';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';

class LineSearchQueryDto extends createZodDto(lineSearchQuerySchema) {}
class VariantScheduleQueryDto extends createZodDto(variantScheduleQuerySchema) {}

@Controller('lines')
@UseGuards(SessionGuard)
export class LinesController {
  /**
   * Receives the use cases that search the lines and read the schedule of a direction.
   */
  constructor(
    @Inject(SearchLines) private readonly searchLines: SearchLines,
    @Inject(GetVariantSchedule) private readonly getVariantSchedule: GetVariantSchedule,
  ) {}

  /**
   * Searches the lines by code, name or terminal for the request screen; answers 400 validation_failed for a missing, short or long query.
   */
  @Get()
  async search(@Query() query: LineSearchQueryDto): Promise<LineSearchResult[]> {
    return this.searchLines.execute(query.q);
  }

  /**
   * Returns the stops of a line direction in order and its frequency bands on the day, for the waiting screen; answers 400 for a missing or invalid day and 404 line_variant_not_found for an unknown direction.
   */
  @Get('variants/:id/schedule')
  async schedule(
    @Param(
      'id',
      new ParseUUIDPipe({
        exceptionFactory: () => new NotFoundException({ message: 'line_variant_not_found' }),
      }),
    )
    variantId: string,
    @Query() query: VariantScheduleQueryDto,
  ): Promise<VariantSchedule> {
    try {
      return await this.getVariantSchedule.execute(variantId, query.day);
    } catch (error) {
      if (error instanceof LineVariantNotFoundError) {
        throw new NotFoundException({ message: 'line_variant_not_found' });
      }
      throw error;
    }
  }
}
