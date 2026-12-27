import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { PRISMA } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { GenerateDossier } from './application/generate-dossier.use-case';
import { DOSSIER_REPOSITORY, type DossierRepository } from './application/ports';
import { RegisterProtocol } from './application/register-protocol.use-case';
import { PrismaDossierRepository } from './infrastructure/prisma-dossier.repository';
import { DossiersController } from './presentation/dossiers.controller';
import { ProtocolsController } from './presentation/protocols.controller';

@Module({
  imports: [AuthModule],
  controllers: [DossiersController, ProtocolsController],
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
    {
      provide: RegisterProtocol,
      useFactory: (dossiers: DossierRepository) => new RegisterProtocol(dossiers, () => new Date()),
      inject: [DOSSIER_REPOSITORY],
    },
  ],
})
export class DossiersModule {}
