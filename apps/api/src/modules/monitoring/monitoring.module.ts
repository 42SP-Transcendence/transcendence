import { Logger, Module } from '@nestjs/common';
import { COLLECTION_CHANGED_CHANNEL, type PrismaClient } from '@transcendence/database';

import { loadApiEnv } from '../../config/env';
import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ListMyMonitoring } from './application/list-my-monitoring.use-case';
import { MONITORING_REPOSITORY, type MonitoringRepository } from './application/ports';
import { RequestMonitoring } from './application/request-monitoring.use-case';
import { WatchMyMonitoring } from './application/watch-my-monitoring.use-case';
import { postgresNotifications } from './infrastructure/postgres-notifications';
import { PrismaMonitoringRepository } from './infrastructure/prisma-monitoring.repository';
import { MonitoringController } from './presentation/monitoring.controller';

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
      useFactory: (list: ListMyMonitoring, monitoring: MonitoringRepository) => {
        const logger = new Logger(WatchMyMonitoring.name);
        const report = (error: unknown) => logger.error(error);
        return new WatchMyMonitoring(
          list,
          monitoring,
          postgresNotifications(loadApiEnv().DATABASE_URL, COLLECTION_CHANGED_CHANNEL, report),
          report,
        );
      },
      inject: [ListMyMonitoring, MONITORING_REPOSITORY],
    },
  ],
})
export class MonitoringModule {}
