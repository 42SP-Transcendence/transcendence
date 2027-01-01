import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { GetLineMetrics } from './application/get-line-metrics.use-case';
import { METRICS_REPOSITORY, type MetricsRepository } from './application/ports';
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
  ],
})
export class MetricsModule {}
