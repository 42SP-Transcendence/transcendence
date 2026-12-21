import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ListMyMonitoring } from './application/list-my-monitoring.use-case';
import { MONITORING_REPOSITORY, type MonitoringRepository } from './application/ports';
import { RequestMonitoring } from './application/request-monitoring.use-case';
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
        new RequestMonitoring(monitoring, () => new Date()),
      inject: [MONITORING_REPOSITORY],
    },
    {
      provide: ListMyMonitoring,
      useFactory: (monitoring: MonitoringRepository) => new ListMyMonitoring(monitoring),
      inject: [MONITORING_REPOSITORY],
    },
  ],
})
export class MonitoringModule {}
