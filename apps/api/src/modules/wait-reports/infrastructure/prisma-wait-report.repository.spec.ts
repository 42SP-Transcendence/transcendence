import type { PrismaClient } from '@transcendence/database';

import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { StopNotOnLineError } from '../domain/stop-not-on-line.error';
import { PrismaWaitReportRepository } from './prisma-wait-report.repository';

const report = {
  userId: 'ana',
  lineVariantId: 'variant-1',
  stopId: '260015039',
  startedAt: new Date('2026-12-15T21:00:00Z'),
  endedAt: new Date('2026-12-15T21:40:00Z'),
  outcome: 'boarded' as const,
};

/**
 * Builds a repository over a Prisma double that records the stop lookup and every write.
 */
function setup({ variant = true, served = true } = {}) {
  const lookups: unknown[] = [];
  const writes: unknown[] = [];
  const prisma = {
    lineVariant: {
      findUnique: () => Promise.resolve(variant ? { routeId: '8000-10', directionId: 1 } : null),
    },
    stopTime: {
      findFirst: (args: unknown) => {
        lookups.push(args);
        return Promise.resolve(served ? { tripId: 'trip-1' } : null);
      },
    },
    waitReport: {
      create: (args: { data: Record<string, unknown> }) => {
        writes.push(args);
        return Promise.resolve({
          id: 'report-1',
          lineVariantId: 'variant-1',
          stopId: 260015039n,
          startedAt: report.startedAt,
          endedAt: report.endedAt,
          outcome: 'boarded',
          createdAt: new Date('2026-12-21T12:00:00Z'),
        });
      },
    },
  };
  return {
    repository: new PrismaWaitReportRepository(prisma as unknown as PrismaClient),
    lookups,
    writes,
  };
}

describe('PrismaWaitReportRepository', () => {
  it('stores the wait when a trip of the route and direction stops at the stop', async () => {
    const { repository, lookups, writes } = setup();

    await expect(repository.create(report)).resolves.toEqual({
      id: 'report-1',
      lineVariantId: 'variant-1',
      stopId: '260015039',
      startedAt: report.startedAt,
      endedAt: report.endedAt,
      outcome: 'boarded',
      createdAt: new Date('2026-12-21T12:00:00Z'),
    });
    expect(lookups).toEqual([
      {
        where: { stopId: 260015039n, trip: { routeId: '8000-10', directionId: 1 } },
        select: { tripId: true },
      },
    ]);
    expect(writes[0]).toMatchObject({ data: { userId: 'ana', stopId: 260015039n } });
  });

  it('refuses an unknown line variant without writing', async () => {
    const { repository, writes } = setup({ variant: false });

    await expect(repository.create(report)).rejects.toThrow(LineVariantNotFoundError);
    expect(writes).toEqual([]);
  });

  it('refuses a stop the line variant does not serve without writing', async () => {
    const { repository, writes } = setup({ served: false });

    await expect(repository.create(report)).rejects.toThrow(StopNotOnLineError);
    expect(writes).toEqual([]);
  });
});
