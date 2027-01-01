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
import { type LineMetrics, lineMetricsQuerySchema } from '@transcendence/schemas';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { GetLineMetrics } from '../application/get-line-metrics.use-case';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';

class LineMetricsQueryDto extends createZodDto(lineMetricsQuerySchema) {}

@Controller('lines')
@UseGuards(SessionGuard)
export class MetricsController {
  constructor(@Inject(GetLineMetrics) private readonly getLineMetrics: GetLineMetrics) {}

  @Get('variants/:id/metrics')
  async metrics(
    @Param(
      'id',
      new ParseUUIDPipe({
        exceptionFactory: () => new NotFoundException({ message: 'line_variant_not_found' }),
      }),
    )
    variantId: string,
    @Query() query: LineMetricsQueryDto,
  ): Promise<LineMetrics> {
    try {
      return await this.getLineMetrics.execute(variantId, query);
    } catch (error) {
      if (error instanceof LineVariantNotFoundError) {
        throw new NotFoundException({ message: 'line_variant_not_found' });
      }
      throw error;
    }
  }
}
