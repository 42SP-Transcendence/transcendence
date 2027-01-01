import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { GetLineMetrics } from './application/get-line-metrics.use-case';
import { GetLineReport } from './application/get-line-report.use-case';
import {
  METRICS_REPOSITORY,
  type MetricsRepository,
  REPORT_RENDERER,
  type ReportRenderer,
} from './application/ports';
import { PdfmakeReportRenderer } from './infrastructure/pdfmake-report.renderer';
import { PrismaMetricsRepository } from './infrastructure/prisma-metrics.repository';
import { MetricsController } from './presentation/metrics.controller';

@Module({
  imports: [AuthModule],
  controllers: [MetricsController],
  providers: [
    {
      provide: METRICS_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaMetricsRepository(prisma),
      inject: [PRISMA],
    },
    {
      provide: GetLineMetrics,
      useFactory: (metrics: MetricsRepository) => new GetLineMetrics(metrics),
      inject: [METRICS_REPOSITORY],
    },
    { provide: REPORT_RENDERER, useClass: PdfmakeReportRenderer },
    {
      provide: GetLineReport,
      useFactory: (metrics: MetricsRepository, read: GetLineMetrics, renderer: ReportRenderer) =>
        new GetLineReport(metrics, read, renderer),
      inject: [METRICS_REPOSITORY, GetLineMetrics, REPORT_RENDERER],
    },
  ],
})
export class MetricsModule {}
