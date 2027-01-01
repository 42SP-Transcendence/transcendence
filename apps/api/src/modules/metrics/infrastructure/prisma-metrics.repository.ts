import { COLLECTION_ASSESSMENT_METHOD, type VehicleReading } from '@transcendence/core';
import type { PrismaClient } from '@transcendence/database';

import type { CollectionData, MetricsRepository, VariantLabel } from '../application/ports';

type HourRow = { jobId: string; startsAt: Date; vehicles: number };

export class PrismaMetricsRepository implements MetricsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findVariant(variantId: string): Promise<VariantLabel | null> {
    const variant = await this.prisma.lineVariant.findUnique({
      where: { id: variantId },
      select: {
        lt: true,
        tl: true,
        directionId: true,
        terminalMain: true,
        terminalSecondary: true,
      },
    });
    return (
      variant && {
        code: `${variant.lt}-${variant.tl}`,
        headsign: variant.directionId === 0 ? variant.terminalMain : variant.terminalSecondary,
      }
    );
  }

  async collections(variantId: string, from: string, to: string): Promise<CollectionData[]> {
    const jobs = await this.prisma.collectionJob.findMany({
      where: {
        lineVariantId: variantId,
        operatingDay: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
      },
      select: {
        id: true,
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
        bandAssessments: {
          where: { methodVersion: COLLECTION_ASSESSMENT_METHOD },
          select: {
            bandStartSecs: true,
            observedCount: true,
            maxObservedGapSecs: true,
            coverageRatio: true,
            gtfsFeedId: true,
          },
        },
      },
    });
    const ids = jobs.map((job) => job.id);
    const hours = await this.prisma.$queryRaw<HourRow[]>`
      WITH RECURSIVE fleet AS (
        SELECT job.id AS job_id,
          (SELECT min(p.vehicle_prefix) FROM vehicle_positions p WHERE p.job_id = job.id) AS prefix
        FROM unnest(${ids}::uuid[]) AS job(id)
        UNION ALL
        SELECT fleet.job_id,
          (SELECT min(p.vehicle_prefix) FROM vehicle_positions p
            WHERE p.job_id = fleet.job_id AND p.vehicle_prefix > fleet.prefix)
        FROM fleet WHERE fleet.prefix IS NOT NULL
      ), polled AS (
        SELECT DISTINCT job_id, date_trunc('hour', requested_at, 'UTC') AS starts_at
        FROM collection_attempts
        WHERE job_id = ANY(${ids}::uuid[]) AND outcome IN ('ok', 'empty')
      )
      SELECT polled.job_id::text AS "jobId", polled.starts_at AS "startsAt",
        count(fleet.prefix)::int AS vehicles
      FROM polled
      LEFT JOIN fleet ON fleet.job_id = polled.job_id AND EXISTS (
        SELECT 1 FROM vehicle_positions p
        WHERE p.job_id = polled.job_id AND p.vehicle_prefix = fleet.prefix
          AND p.observed_at >= polled.starts_at
          AND p.observed_at < polled.starts_at + interval '1 hour')
      GROUP BY 1, 2
      ORDER BY 1, 2`;
    return jobs.map((job) => ({
      jobId: job.id,
      day: job.operatingDay.toISOString().slice(0, 10),
      intervalSecs: job.intervalSecs,
      terminal: job.scheduledStops[0] ?? null,
      bands: job.scheduledBands,
      assessedBands: job.bandAssessments
        .filter((band) => band.gtfsFeedId === job.gtfsFeedId)
        .map((band) => ({
          bandStartSecs: band.bandStartSecs,
          observedCount: band.observedCount,
          maxObservedGapSecs: band.maxObservedGapSecs,
          coverageRatio: Number(band.coverageRatio),
        })),
      attempts: job.attempts,
      hours: hours
        .filter((row) => row.jobId === job.id)
        .map(({ startsAt, vehicles }) => ({ startsAt, vehicles })),
    }));
  }

  async readings(jobId: string): Promise<VehicleReading[]> {
    return this.prisma.vehiclePosition.findMany({
      where: { jobId },
      select: { vehiclePrefix: true, observedAt: true, lat: true, lon: true },
    });
  }
}
