import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { WAIT_REPORT_REPOSITORY, type WaitReportRepository } from './application/ports';
import { ReportWait } from './application/report-wait.use-case';
import { PrismaWaitReportRepository } from './infrastructure/prisma-wait-report.repository';
import { WaitReportsController } from './presentation/wait-reports.controller';

@Module({
  imports: [AuthModule],
  controllers: [WaitReportsController],
  providers: [
    {
      provide: WAIT_REPORT_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaWaitReportRepository(prisma),
      inject: [PRISMA],
    },
    {
      provide: ReportWait,
      useFactory: (reports: WaitReportRepository) => new ReportWait(reports),
      inject: [WAIT_REPORT_REPOSITORY],
    },
  ],
})
export class WaitReportsModule {}
