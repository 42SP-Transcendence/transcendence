import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { type LineMetrics, lineMetricsQuerySchema } from '@transcendence/schemas';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { GetLineMetrics } from '../application/get-line-metrics.use-case';
import { GetLineReport } from '../application/get-line-report.use-case';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';

class LineMetricsQueryDto extends createZodDto(lineMetricsQuerySchema) {}

function variantIdPipe(): ParseUUIDPipe {
  return new ParseUUIDPipe({
    exceptionFactory: () => new NotFoundException({ message: 'line_variant_not_found' }),
  });
}

async function orNotFound<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof LineVariantNotFoundError) {
      throw new NotFoundException({ message: 'line_variant_not_found' });
    }
    throw error;
  }
}

@Controller('lines')
@UseGuards(SessionGuard)
export class MetricsController {
  constructor(
    @Inject(GetLineMetrics) private readonly getLineMetrics: GetLineMetrics,
    @Inject(GetLineReport) private readonly getLineReport: GetLineReport,
  ) {}

  @Get('variants/:id/metrics')
  async metrics(
    @Param('id', variantIdPipe()) variantId: string,
    @Query() query: LineMetricsQueryDto,
  ): Promise<LineMetrics> {
    return orNotFound(() => this.getLineMetrics.execute(variantId, query));
  }

  @Get('variants/:id/metrics/pdf')
  async report(
    @Param('id', variantIdPipe()) variantId: string,
    @Query() query: LineMetricsQueryDto,
  ): Promise<StreamableFile> {
    const { fileName, content } = await orNotFound(() =>
      this.getLineReport.execute(variantId, query),
    );
    return new StreamableFile(content, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
