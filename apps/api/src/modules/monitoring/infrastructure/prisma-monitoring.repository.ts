import type { PrismaClient } from '@transcendence/database';

import type {
  MonitoringRepository,
  MonitoringToStore,
  StoredMonitoring,
} from '../application/ports';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';

export class PrismaMonitoringRepository implements MonitoringRepository {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Creates or reuses the collection and the user's request in one transaction; duplicates are skipped instead of caught, because a unique violation would abort the transaction.
   */
  async request(monitoring: MonitoringToStore): Promise<StoredMonitoring> {
    const { userId, lineVariantId, intervalSecs, firstPollAt } = monitoring;
    const operatingDay = new Date(`${monitoring.operatingDay.toString()}T00:00:00Z`);
    return this.prisma.$transaction(
      async (tx) => {
        const variant = await tx.lineVariant.findUnique({
          where: { id: lineVariantId },
          select: { id: true },
        });
        if (!variant) {
          throw new LineVariantNotFoundError();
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
}
