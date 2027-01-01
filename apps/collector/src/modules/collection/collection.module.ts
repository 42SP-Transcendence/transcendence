import { Module } from '@nestjs/common';
import type { PrismaClient } from '@transcendence/database';

import { loadCollectorEnv } from '../../config/env';
import { PRISMA } from '../../database/database.module';
import { AssessFinishedCollections } from './application/assess-finished-collections.use-case';
import { BAND_ASSESSMENTS, type BandAssessments } from './application/band-assessments';
import { COLLECTION_JOBS, type CollectionJobs } from './application/collection-jobs';
import { RequestCollection } from './application/request-collection.use-case';
import { RunDueCollections } from './application/run-due-collections.use-case';
import { TRANSIT_DATA_SOURCE, type TransitDataSource } from './application/transit-data-source';
import { OlhoVivoAdapter } from './infrastructure/olho-vivo/olho-vivo.adapter';
import { OlhoVivoHttpClient } from './infrastructure/olho-vivo/olho-vivo-http.client';
import { RateLimiter } from './infrastructure/olho-vivo/rate-limiter';
import { PrismaBandAssessments } from './infrastructure/prisma-band-assessments';
import { PrismaCollectionJobs } from './infrastructure/prisma-collection-jobs';
import { AssessmentScheduler } from './presentation/assessment.scheduler';
import {
  COLLECTION_ENABLED,
  CollectionScheduler,
  TICK_MS,
} from './presentation/collection.scheduler';

@Module({
  providers: [
    {
      provide: OlhoVivoHttpClient,
      useFactory: () => {
        const env = loadCollectorEnv();
        return new OlhoVivoHttpClient({
          token: env.SPTRANS_API_TOKEN,
          limiter: new RateLimiter({ perSecond: env.OLHO_VIVO_MAX_REQUESTS_PER_SECOND }),
        });
      },
    },
    {
      provide: TRANSIT_DATA_SOURCE,
      useFactory: (client: OlhoVivoHttpClient) => new OlhoVivoAdapter(client),
      inject: [OlhoVivoHttpClient],
    },
    {
      provide: COLLECTION_JOBS,
      useFactory: (prisma: PrismaClient) => new PrismaCollectionJobs(prisma),
      inject: [PRISMA],
    },
    {
      provide: RequestCollection,
      useFactory: (jobs: CollectionJobs) => new RequestCollection(jobs),
      inject: [COLLECTION_JOBS],
    },
    {
      provide: RunDueCollections,
      useFactory: (jobs: CollectionJobs, source: TransitDataSource) =>
        new RunDueCollections(
          jobs,
          source,
          () => new Date(),
          (loadCollectorEnv().OLHO_VIVO_MAX_REQUESTS_PER_SECOND * TICK_MS) / 1000,
        ),
      inject: [COLLECTION_JOBS, TRANSIT_DATA_SOURCE],
    },
    {
      provide: COLLECTION_ENABLED,
      useFactory: () => loadCollectorEnv().SPTRANS_API_TOKEN !== undefined,
    },
    {
      provide: BAND_ASSESSMENTS,
      useFactory: (prisma: PrismaClient) => new PrismaBandAssessments(prisma),
      inject: [PRISMA],
    },
    {
      provide: AssessFinishedCollections,
      useFactory: (assessments: BandAssessments) => new AssessFinishedCollections(assessments),
      inject: [BAND_ASSESSMENTS],
    },
    CollectionScheduler,
    AssessmentScheduler,
  ],
  exports: [TRANSIT_DATA_SOURCE, RequestCollection],
})
export class CollectionModule {}
