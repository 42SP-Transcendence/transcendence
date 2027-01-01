import { Logger, Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';
import { timer } from 'rxjs';

import { loadApiEnv } from '../../config/env';
import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ListMyMonitoring } from './application/list-my-monitoring.use-case';
import { MONITORING_REPOSITORY, type MonitoringRepository } from './application/ports';
import { RequestMonitoring } from './application/request-monitoring.use-case';
import { WatchMyMonitoring } from './application/watch-my-monitoring.use-case';
import { PrismaMonitoringRepository } from './infrastructure/prisma-monitoring.repository';
import { MonitoringController } from './presentation/monitoring.controller';

const WATCH_INTERVAL_MS = 5_000;

@Module({
  imports: [AuthModule],
  controllers: [MonitoringController],
  providers: [
    {
      provide: MONITORING_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaMonitoringRepository(prisma),
      inject: [PRISMA],
    },
    {
      provide: RequestMonitoring,
      useFactory: (monitoring: MonitoringRepository) =>
        new RequestMonitoring(
          monitoring,
          () => new Date(),
          loadApiEnv().COLLECTOR_MAX_ACTIVE_DIRECTIONS,
        ),
      inject: [MONITORING_REPOSITORY],
    },
    {
      provide: ListMyMonitoring,
      useFactory: (monitoring: MonitoringRepository) => new ListMyMonitoring(monitoring),
      inject: [MONITORING_REPOSITORY],
    },
    {
      provide: WatchMyMonitoring,
      useFactory: (list: ListMyMonitoring) => {
        const logger = new Logger(WatchMyMonitoring.name);
        return new WatchMyMonitoring(list, timer(0, WATCH_INTERVAL_MS), (error) =>
          logger.error(error),
        );
      },
      inject: [ListMyMonitoring],
    },
  ],
})
export class MonitoringModule {}
