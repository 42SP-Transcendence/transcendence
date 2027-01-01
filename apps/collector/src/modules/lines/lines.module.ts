import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { loadCollectorEnv } from '../../config/env';
import { PRISMA } from '../../database/database.module';
import {
  TRANSIT_DATA_SOURCE,
  type TransitDataSource,
} from '../collection/application/transit-data-source';
import { OlhoVivoAdapter } from '../collection/infrastructure/olho-vivo/olho-vivo.adapter';
import { OlhoVivoHttpClient } from '../collection/infrastructure/olho-vivo/olho-vivo-http.client';
import { RateLimiter } from '../collection/infrastructure/olho-vivo/rate-limiter';
import { LINE_VARIANT_REPOSITORY, type LineVariantRepository } from './application/ports';
import { SyncLineVariants } from './application/sync-line-variants.use-case';
import { PrismaLineVariantRepository } from './infrastructure/prisma-line-variant.repository';

const PROGRESS_EVERY = 50;

/**
 * Prints the progress of a long run every 50 lines.
 */
function printProgress(done: number, total: number): void {
  if (done % PROGRESS_EVERY === 0) {
    console.error(`${done} of ${total} lines queried`);
  }
}

@Module({
  providers: [
    {
      provide: TRANSIT_DATA_SOURCE,
      useFactory: () => {
        const env = loadCollectorEnv();
        return new OlhoVivoAdapter(
          new OlhoVivoHttpClient({
            token: env.SPTRANS_API_TOKEN,
            limiter: new RateLimiter({ perSecond: env.OLHO_VIVO_MAX_REQUESTS_PER_SECOND }),
          }),
        );
      },
    },
    {
      provide: LINE_VARIANT_REPOSITORY,
      useFactory: (prisma: PrismaClient) => new PrismaLineVariantRepository(prisma),
      inject: [PRISMA],
    },
    {
      provide: SyncLineVariants,
      useFactory: (variants: LineVariantRepository, source: TransitDataSource) =>
        new SyncLineVariants(variants, source, { onProgress: printProgress }),
      inject: [LINE_VARIANT_REPOSITORY, TRANSIT_DATA_SOURCE],
    },
  ],
  exports: [SyncLineVariants],
})
export class LinesModule {}
