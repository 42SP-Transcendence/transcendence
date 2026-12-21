import type { PrismaClient } from '@transcendence/database';

import type {
  StoredWaitReport,
  WaitReportRepository,
  WaitReportToStore,
} from '../application/ports';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { StopNotOnLineError } from '../domain/stop-not-on-line.error';

export class PrismaWaitReportRepository implements WaitReportRepository {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Stores the wait after checking that the line variant exists and that some GTFS trip of its route and direction stops at the stop.
   */
  async create(report: WaitReportToStore): Promise<StoredWaitReport> {
    const stopId = BigInt(report.stopId);
    const variant = await this.prisma.lineVariant.findUnique({
      where: { id: report.lineVariantId },
      select: { routeId: true, directionId: true },
    });
    if (!variant) {
      throw new LineVariantNotFoundError();
    }
    const served = await this.prisma.stopTime.findFirst({
      where: { stopId, trip: { routeId: variant.routeId, directionId: variant.directionId } },
      select: { tripId: true },
    });
    if (!served) {
      throw new StopNotOnLineError();
    }
    const row = await this.prisma.waitReport.create({
      data: {
        userId: report.userId,
        lineVariantId: report.lineVariantId,
        stopId,
        startedAt: report.startedAt,
        endedAt: report.endedAt,
        outcome: report.outcome,
      },
      select: {
        id: true,
        lineVariantId: true,
        stopId: true,
        startedAt: true,
        endedAt: true,
        outcome: true,
        createdAt: true,
      },
    });
    return { ...row, stopId: row.stopId.toString() };
  }
}
