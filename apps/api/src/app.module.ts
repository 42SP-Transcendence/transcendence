import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { MailModule } from './mail/mail.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { DossiersModule } from './modules/dossiers/dossiers.module';
import { LinesModule } from './modules/lines/lines.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';
import { ProtocolsModule } from './modules/protocols/protocols.module';
import { WaitReportsModule } from './modules/wait-reports/wait-reports.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    DatabaseModule,
    HealthModule,
    MailModule,
    AuthModule,
    MonitoringModule,
    LinesModule,
    MetricsModule,
    AdminModule,
    DossiersModule,
    ProtocolsModule,
    WaitReportsModule,
  ],
})
export class AppModule {}
