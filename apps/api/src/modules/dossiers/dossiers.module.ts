import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { GenerateDossier } from './application/generate-dossier.use-case';
import { DOSSIER_REPOSITORY, type DossierRepository } from './application/ports';
import { PrismaDossierRepository } from './infrastructure/prisma-dossier.repository';
import { DossiersController } from './presentation/dossiers.controller';

@Module({
  imports: [AuthModule],
  controllers: [DossiersController],
  providers: [
    {
      provide: DOSSIER_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaDossierRepository(prisma),
      inject: [PRISMA],
    },
    {
      provide: GenerateDossier,
      useFactory: (dossiers: DossierRepository) => new GenerateDossier(dossiers),
      inject: [DOSSIER_REPOSITORY],
    },
  ],
})
export class DossiersModule {}
