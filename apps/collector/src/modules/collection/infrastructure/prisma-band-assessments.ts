import { OperatingDay } from '@transcendence/core';
import type { PrismaClient } from '@transcendence/database';

import type {
  AssessmentRecord,
  BandAssessments,
  CollectionEvidence,
} from '../application/band-assessments';

export class PrismaBandAssessments implements BandAssessments {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Lists the finished collections with a frozen feed, bands and stops that have no assessment by that method for their feed, oldest first.
   */
  async findUnassessed(methodVersion: string, limit: number): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ jobId: string }[]>`
      SELECT job.id AS "jobId" FROM collection_jobs AS job
      WHERE job.status = 'done'
        AND job.gtfs_feed_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM scheduled_bands AS band WHERE band.job_id = job.id)
        AND EXISTS (SELECT 1 FROM scheduled_stop_offsets AS stop WHERE stop.job_id = job.id)
        AND NOT EXISTS (
          SELECT 1 FROM band_assessments AS assessment
          WHERE assessment.job_id = job.id
            AND assessment.method_version = ${methodVersion}
            AND assessment.gtfs_feed_id = job.gtfs_feed_id)
      ORDER BY job.finished_at, job.id
      LIMIT ${limit}`;
    return rows.map((row) => row.jobId);
  }

  /**
   * Reads the day, feed, frozen bands, first stop, polls and positions of a collection; returns null when it is gone or lacks a feed or a first stop.
   */
  async loadEvidence(jobId: string): Promise<CollectionEvidence | null> {
    const job = await this.prisma.collectionJob.findUnique({
      where: { id: jobId },
      select: {
        operatingDay: true,
        intervalSecs: true,
        gtfsFeedId: true,
        scheduledBands: {
          select: {
            bandStartSecs: true,
            bandEndSecs: true,
            scheduledHeadwaySecs: true,
            expectedCount: true,
          },
          orderBy: { bandStartSecs: 'asc' },
        },
        scheduledStops: {
          select: { lat: true, lon: true },
          orderBy: { stopSequence: 'asc' },
          take: 1,
        },
        attempts: { select: { requestedAt: true, outcome: true }, orderBy: { requestedAt: 'asc' } },
        positions: { select: { vehiclePrefix: true, observedAt: true, lat: true, lon: true } },
      },
    });
    const terminal = job?.scheduledStops[0];
    if (!job || job.gtfsFeedId === null || !terminal) {
      return null;
    }
    return {
      jobId,
      operatingDay: OperatingDay.parse(job.operatingDay.toISOString().slice(0, 10)),
      intervalSecs: job.intervalSecs,
      gtfsFeedId: job.gtfsFeedId,
      terminal,
      bands: job.scheduledBands,
      attempts: job.attempts,
      readings: job.positions,
    };
  }

  /**
   * Stores one row per band, skipping those another collector already stored for the same job, band, method and feed; returns how many were stored.
   */
  async save(record: AssessmentRecord): Promise<number> {
    const { count } = await this.prisma.bandAssessment.createMany({
      data: record.assessments.map((assessment) => ({
        jobId: record.jobId,
        bandStartSecs: assessment.bandStartSecs,
        bandEndSecs: assessment.bandEndSecs,
        scheduledHeadwaySecs: assessment.scheduledHeadwaySecs,
        maxObservedGapSecs: assessment.maxObservedGapSecs,
        observedCount: assessment.observedCount,
        expectedCount: assessment.expectedCount,
        coverageRatio: assessment.coverageRatio,
        verdict: assessment.verdict,
        methodVersion: record.methodVersion,
        gtfsFeedId: record.gtfsFeedId,
      })),
      skipDuplicates: true,
    });
    return count;
  }
}
