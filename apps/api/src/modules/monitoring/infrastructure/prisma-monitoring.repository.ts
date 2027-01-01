import { COLLECTION_CHANGED_CHANNEL, type PrismaClient } from '@transcendence/database';
import type { LastCollectionAttempt, MyMonitoringRequest } from '@transcendence/schemas';

import type {
  MonitoringRepository,
  MonitoringToStore,
  StoredMonitoring,
} from '../application/ports';
import { CollectorFullError } from '../domain/collector-full.error';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { TooManyOpenRequestsError } from '../domain/too-many-open-requests.error';

type LastAttemptRow = {
  jobId: string;
  requestedAt: Date;
  outcome: LastCollectionAttempt['outcome'];
  vehicleCount: number;
};

export class PrismaMonitoringRepository implements MonitoringRepository {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Creates or reuses the collection and the user's request in one transaction; a repeated request is returned as it is, a new one is refused for a direction without a GTFS trip, then locks the user's row and counts their open requests, so two requests at once cannot both pass the limit; duplicates are skipped instead of caught, because a unique violation would abort the transaction.
   */
  async request(monitoring: MonitoringToStore): Promise<StoredMonitoring> {
    const { userId, lineVariantId, intervalSecs, firstPollAt, maxOpenRequests } = monitoring;
    const { maxActiveDirections } = monitoring;
    const operatingDay = new Date(`${monitoring.operatingDay.toString()}T00:00:00Z`);
    const openFrom = new Date(`${monitoring.openFrom.toString()}T00:00:00Z`);
    return this.prisma.$transaction(
      async (tx) => {
        const variant = await tx.lineVariant.findUnique({
          where: { id: lineVariantId },
          select: { routeId: true, directionId: true },
        });
        if (!variant) {
          throw new LineVariantNotFoundError();
        }
        const existing = await tx.monitoringRequest.findUnique({
          where: {
            userId_lineVariantId_operatingDay: { userId, lineVariantId, operatingDay },
          },
          select: { id: true, collectionJobId: true },
        });
        if (existing) {
          return { ...existing, created: false };
        }
        const trip = await tx.trip.findFirst({
          where: { routeId: variant.routeId, directionId: variant.directionId },
          select: { tripId: true },
        });
        if (!trip) {
          throw new LineVariantNotFoundError();
        }
        await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        const open = await tx.monitoringRequest.count({
          where: { userId, operatingDay: { gte: openFrom } },
        });
        if (open >= maxOpenRequests) {
          throw new TooManyOpenRequestsError();
        }
        const jobKey = { lineVariantId_operatingDay: { lineVariantId, operatingDay } };
        const collected = await tx.collectionJob.findUnique({
          where: jobKey,
          select: { id: true },
        });
        if (!collected) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('collector-capacity'))`;
          const joined = await tx.collectionJob.findUnique({
            where: jobKey,
            select: { id: true },
          });
          if (!joined) {
            const active = await tx.collectionJob.count({
              where: { operatingDay, status: { in: ['pending', 'running'] } },
            });
            if (active >= maxActiveDirections) {
              throw new CollectorFullError();
            }
          }
        }
        await tx.collectionJob.createMany({
          data: [{ lineVariantId, operatingDay, intervalSecs, nextPollAt: firstPollAt }],
          skipDuplicates: true,
        });
        const job = await tx.collectionJob.findUniqueOrThrow({
          where: jobKey,
          select: { id: true },
        });
        const { count } = await tx.monitoringRequest.createMany({
          data: [{ userId, lineVariantId, operatingDay, collectionJobId: job.id }],
          skipDuplicates: true,
        });
        if (count === 1) {
          await tx.$executeRaw`SELECT pg_notify(${COLLECTION_CHANGED_CHANNEL}, ${job.id})`;
        }
        const request = await tx.monitoringRequest.findUniqueOrThrow({
          where: {
            userId_lineVariantId_operatingDay: { userId, lineVariantId, operatingDay },
          },
          select: { id: true, collectionJobId: true },
        });
        return { ...request, created: count === 1 };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  /**
   * Reads the user's latest requests with the status and the last poll of their collections, newest operating day first, naming each direction by the terminal it heads to.
   */
  async listByUser(userId: string, limit: number): Promise<MyMonitoringRequest[]> {
    const rows = await this.prisma.monitoringRequest.findMany({
      where: { userId },
      orderBy: [{ operatingDay: 'desc' }, { createdAt: 'desc' }],
      take: limit,
      select: {
        id: true,
        operatingDay: true,
        createdAt: true,
        collectionJobId: true,
        collectionJob: { select: { status: true } },
        lineVariant: {
          select: { routeId: true, directionId: true, terminalMain: true, terminalSecondary: true },
        },
      },
    });
    const lastAttempts = await this.lastAttempts(rows.map((row) => row.collectionJobId));
    return rows.map(
      ({ id, operatingDay, createdAt, collectionJobId, collectionJob, lineVariant }) => ({
        id,
        operatingDay: operatingDay.toISOString().slice(0, 10),
        status: collectionJob.status,
        routeId: lineVariant.routeId,
        directionId: lineVariant.directionId === 1 ? 1 : 0,
        headsign:
          lineVariant.directionId === 1 ? lineVariant.terminalSecondary : lineVariant.terminalMain,
        createdAt: createdAt.toISOString(),
        lastAttempt: lastAttempts.get(collectionJobId) ?? null,
      }),
    );
  }

  async listFollowers(collectionJobId: string, userIds: string[]): Promise<string[]> {
    const rows = await this.prisma.monitoringRequest.findMany({
      where: { collectionJobId, userId: { in: userIds } },
      distinct: ['userId'],
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }

  /**
   * Reads only the newest poll of each collection through the index on job and time, because a day of collection holds thousands of polls.
   */
  private async lastAttempts(jobIds: string[]): Promise<Map<string, LastCollectionAttempt>> {
    if (jobIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<LastAttemptRow[]>`
      SELECT job.id::text AS "jobId", attempt.requested_at AS "requestedAt",
        attempt.outcome::text AS outcome, attempt.vehicle_count AS "vehicleCount"
      FROM unnest(${jobIds}::uuid[]) AS job(id)
      CROSS JOIN LATERAL (
        SELECT requested_at, outcome, vehicle_count
        FROM collection_attempts
        WHERE job_id = job.id
        ORDER BY requested_at DESC
        LIMIT 1
      ) AS attempt`;
    return new Map(
      rows.map(({ jobId, requestedAt, outcome, vehicleCount }) => [
        jobId,
        { requestedAt: requestedAt.toISOString(), outcome, vehicleCount },
      ]),
    );
  }
}
