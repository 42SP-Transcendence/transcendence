import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { GetVariantSchedule } from './application/get-variant-schedule.use-case';
import { LINE_REPOSITORY, type LineRepository } from './application/ports';
import { SearchLines } from './application/search-lines.use-case';
import { PrismaLineRepository } from './infrastructure/prisma-line.repository';
import { LinesController } from './presentation/lines.controller';

@Module({
  imports: [AuthModule],
  controllers: [LinesController],
  providers: [
    {
      provide: LINE_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaLineRepository(prisma),
      inject: [PRISMA],
    },
    {
      provide: SearchLines,
      useFactory: (lines: LineRepository) => new SearchLines(lines),
      inject: [LINE_REPOSITORY],
    },
    {
      provide: GetVariantSchedule,
      useFactory: (lines: LineRepository) => new GetVariantSchedule(lines),
      inject: [LINE_REPOSITORY],
    },
  ],
})
export class LinesModule {}
