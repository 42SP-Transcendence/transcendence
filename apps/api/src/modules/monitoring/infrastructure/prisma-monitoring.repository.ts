import type { PrismaClient } from '@transcendence/database';
import type { MyMonitoringRequest } from '@transcendence/schemas';

import type {
  MonitoringRepository,
  MonitoringToStore,
  StoredMonitoring,
} from '../application/ports';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { TooManyOpenRequestsError } from '../domain/too-many-open-requests.error';

export class PrismaMonitoringRepository implements MonitoringRepository {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Creates or reuses the collection and the user's request in one transaction; a repeated request is returned as it is, a new one first locks the user's row and counts their open requests, so two requests at once cannot both pass the limit; duplicates are skipped instead of caught, because a unique violation would abort the transaction.
   */
  async request(monitoring: MonitoringToStore): Promise<StoredMonitoring> {
    const { userId, lineVariantId, intervalSecs, firstPollAt, maxOpenRequests } = monitoring;
    const operatingDay = new Date(`${monitoring.operatingDay.toString()}T00:00:00Z`);
    const openFrom = new Date(`${monitoring.openFrom.toString()}T00:00:00Z`);
    return this.prisma.$transaction(
      async (tx) => {
        const variant = await tx.lineVariant.findUnique({
          where: { id: lineVariantId },
          select: { id: true },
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
        await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        const open = await tx.monitoringRequest.count({
          where: { userId, operatingDay: { gte: openFrom } },
        });
        if (open >= maxOpenRequests) {
          throw new TooManyOpenRequestsError();
        }
        await tx.collectionJob.createMany({
          data: [{ lineVariantId, operatingDay, intervalSecs, nextPollAt: firstPollAt }],
          skipDuplicates: true,
        });
        const job = await tx.collectionJob.findUniqueOrThrow({
          where: { lineVariantId_operatingDay: { lineVariantId, operatingDay } },
          select: { id: true },
        });
        const { count } = await tx.monitoringRequest.createMany({
          data: [{ userId, lineVariantId, operatingDay, collectionJobId: job.id }],
          skipDuplicates: true,
        });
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
   * Reads the user's latest requests with the status of their collections, newest operating day first, naming each direction by the terminal it heads to.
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
        collectionJob: { select: { status: true } },
        lineVariant: {
          select: { routeId: true, directionId: true, terminalMain: true, terminalSecondary: true },
        },
      },
    });
    return rows.map(({ id, operatingDay, createdAt, collectionJob, lineVariant }) => ({
      id,
      operatingDay: operatingDay.toISOString().slice(0, 10),
      status: collectionJob.status,
      routeId: lineVariant.routeId,
      directionId: lineVariant.directionId === 1 ? 1 : 0,
      headsign:
        lineVariant.directionId === 1 ? lineVariant.terminalSecondary : lineVariant.terminalMain,
      createdAt: createdAt.toISOString(),
    }));
  }
}
