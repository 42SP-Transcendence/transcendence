import { OperatingDay } from '@transcendence/core';
import type { PrismaClient } from '@transcendence/database';

import { CollectorFullError } from '../domain/collector-full.error';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { TooManyOpenRequestsError } from '../domain/too-many-open-requests.error';
import { VARIANT_ID } from '../test/fake-monitoring.repository';
import { PrismaMonitoringRepository } from './prisma-monitoring.repository';

const monitoring = {
  userId: 'ana',
  lineVariantId: VARIANT_ID,
  operatingDay: OperatingDay.parse('2026-12-01'),
  intervalSecs: 30,
  firstPollAt: new Date('2026-12-01T15:00:00Z'),
  openFrom: OperatingDay.parse('2026-12-01'),
  maxOpenRequests: 5,
  maxActiveDirections: 150,
};
const key = { lineVariantId: VARIANT_ID, operatingDay: new Date('2026-12-01T00:00:00Z') };

/**
 * Builds a repository over a Prisma double that only works inside a transaction and records every write, every lock and every count of open requests.
 */
function setup({
  variant = true,
  scheduled = true,
  inserted = 1,
  existing = false,
  open = 0,
  collected = false,
  active = 0,
} = {}) {
  const writes: { table: string; args: unknown }[] = [];
  const steps: string[] = [];
  const trips: unknown[] = [];
  const write = (table: string) => (args: unknown) => {
    writes.push({ table, args });
    return Promise.resolve({ count: inserted });
  };
  const tx = {
    $queryRaw: () => {
      steps.push('lock');
      return Promise.resolve([]);
    },
    $executeRaw: () => {
      steps.push('capacity lock');
      return Promise.resolve(0);
    },
    lineVariant: {
      findUnique: () => Promise.resolve(variant ? { routeId: '8000-10', directionId: 1 } : null),
    },
    trip: {
      findFirst: (args: unknown) => {
        trips.push(args);
        return Promise.resolve(scheduled ? { tripId: '8000-10-1' } : null);
      },
    },
    collectionJob: {
      createMany: write('collectionJob'),
      findUniqueOrThrow: () => Promise.resolve({ id: 'job-1' }),
      findUnique: () => Promise.resolve(collected ? { id: 'job-1' } : null),
      count: () => Promise.resolve(active),
    },
    monitoringRequest: {
      createMany: write('monitoringRequest'),
      findUnique: () =>
        Promise.resolve(existing ? { id: 'request-0', collectionJobId: 'job-0' } : null),
      count: (args: unknown) => {
        steps.push(`count ${JSON.stringify(args)}`);
        return Promise.resolve(open);
      },
      findUniqueOrThrow: () => Promise.resolve({ id: 'request-1', collectionJobId: 'job-1' }),
    },
  };
  const prisma = { $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) };
  return {
    repository: new PrismaMonitoringRepository(prisma as unknown as PrismaClient),
    writes,
    steps,
    trips,
  };
}

describe('PrismaMonitoringRepository', () => {
  it('stores the collection and the request in one transaction, skipping duplicates', async () => {
    const { repository, writes } = setup();

    await expect(repository.request(monitoring)).resolves.toEqual({
      id: 'request-1',
      collectionJobId: 'job-1',
      created: true,
    });
    expect(writes).toEqual([
      {
        table: 'collectionJob',
        args: {
          data: [{ ...key, intervalSecs: 30, nextPollAt: monitoring.firstPollAt }],
          skipDuplicates: true,
        },
      },
      {
        table: 'monitoringRequest',
        args: {
          data: [{ ...key, userId: 'ana', collectionJobId: 'job-1' }],
          skipDuplicates: true,
        },
      },
    ]);
  });

  it('returns the existing request when the insert was skipped', async () => {
    const { repository } = setup({ inserted: 0 });

    await expect(repository.request(monitoring)).resolves.toEqual({
      id: 'request-1',
      collectionJobId: 'job-1',
      created: false,
    });
  });

  it('refuses an unknown line variant before writing anything', async () => {
    const { repository, writes } = setup({ variant: false });

    await expect(repository.request(monitoring)).rejects.toBeInstanceOf(LineVariantNotFoundError);
    expect(writes).toEqual([]);
  });

  it('refuses a direction without a GTFS trip before locking or writing', async () => {
    const { repository, writes, steps, trips } = setup({ scheduled: false });

    await expect(repository.request(monitoring)).rejects.toBeInstanceOf(LineVariantNotFoundError);
    expect(trips).toEqual([
      { where: { routeId: '8000-10', directionId: 1 }, select: { tripId: true } },
    ]);
    expect(writes).toEqual([]);
    expect(steps).toEqual([]);
  });

  it('locks the user and counts the open requests from today before writing', async () => {
    const { repository, steps } = setup({ open: 4 });

    await expect(repository.request(monitoring)).resolves.toMatchObject({ created: true });
    expect(steps).toEqual([
      'lock',
      `count ${JSON.stringify({ where: { userId: 'ana', operatingDay: { gte: '2026-12-01T00:00:00.000Z' } } })}`,
      'capacity lock',
    ]);
  });

  it('refuses a new request past the open limit without writing anything', async () => {
    const { repository, writes } = setup({ open: 5 });

    await expect(repository.request(monitoring)).rejects.toBeInstanceOf(TooManyOpenRequestsError);
    expect(writes).toEqual([]);
  });

  it('refuses a new direction when the collector is full without writing anything', async () => {
    const { repository, writes } = setup({ active: 150 });

    await expect(repository.request(monitoring)).rejects.toBeInstanceOf(CollectorFullError);
    expect(writes).toEqual([]);
  });

  it('accepts a direction that is already collected even when the collector is full', async () => {
    const { repository, steps } = setup({ collected: true, active: 150 });

    await expect(repository.request(monitoring)).resolves.toMatchObject({ created: true });
    expect(steps).not.toContain('capacity lock');
  });

  it('returns a repeated request as it is, even at the limit, without counting', async () => {
    const { repository, writes, steps } = setup({ existing: true, open: 5 });

    await expect(repository.request(monitoring)).resolves.toEqual({
      id: 'request-0',
      collectionJobId: 'job-0',
      created: false,
    });
    expect(writes).toEqual([]);
    expect(steps).toEqual([]);
  });
});

describe('PrismaMonitoringRepository.listByUser', () => {
  /**
   * Builds a repository over a Prisma double that answers findMany with the given rows and the raw query with the given last polls, recording the arguments of both.
   */
  function listing(rows: unknown[], attempts: unknown[] = []) {
    const calls: unknown[] = [];
    const polled: unknown[][] = [];
    const prisma = {
      monitoringRequest: {
        findMany: (args: unknown) => {
          calls.push(args);
          return Promise.resolve(rows);
        },
      },
      $queryRaw: (_strings: TemplateStringsArray, ...values: unknown[]) => {
        polled.push(values);
        return Promise.resolve(attempts);
      },
    };
    return {
      repository: new PrismaMonitoringRepository(prisma as unknown as PrismaClient),
      calls,
      polled,
    };
  }

  const variant = {
    routeId: '8000-10',
    terminalMain: 'LAPA',
    terminalSecondary: 'TERM. PQ. D. PEDRO II',
  };

  it('reads only the user, newest day first, up to the limit', async () => {
    const { repository, calls, polled } = listing([]);

    await repository.listByUser('ana', 50);

    expect(calls).toEqual([
      expect.objectContaining({
        where: { userId: 'ana' },
        orderBy: [{ operatingDay: 'desc' }, { createdAt: 'desc' }],
        take: 50,
      }),
    ]);
    expect(polled).toEqual([]);
  });

  it('names each direction by the terminal it heads to and keeps the collection status and last poll', async () => {
    const { repository, polled } = listing(
      [
        {
          id: 'request-2',
          operatingDay: new Date('2026-12-02T00:00:00Z'),
          createdAt: new Date('2026-12-01T16:00:00Z'),
          collectionJobId: 'job-2',
          collectionJob: { status: 'pending' },
          lineVariant: { ...variant, directionId: 1 },
        },
        {
          id: 'request-1',
          operatingDay: new Date('2026-12-01T00:00:00Z'),
          createdAt: new Date('2026-12-01T15:00:00Z'),
          collectionJobId: 'job-1',
          collectionJob: { status: 'running' },
          lineVariant: { ...variant, directionId: 0 },
        },
      ],
      [
        {
          jobId: 'job-1',
          requestedAt: new Date('2026-12-01T15:30:00Z'),
          outcome: 'ok',
          vehicleCount: 12,
        },
      ],
    );

    await expect(repository.listByUser('ana', 50)).resolves.toEqual([
      {
        id: 'request-2',
        operatingDay: '2026-12-02',
        status: 'pending',
        routeId: '8000-10',
        directionId: 1,
        headsign: 'TERM. PQ. D. PEDRO II',
        createdAt: '2026-12-01T16:00:00.000Z',
        lastAttempt: null,
      },
      {
        id: 'request-1',
        operatingDay: '2026-12-01',
        status: 'running',
        routeId: '8000-10',
        directionId: 0,
        headsign: 'LAPA',
        createdAt: '2026-12-01T15:00:00.000Z',
        lastAttempt: { requestedAt: '2026-12-01T15:30:00.000Z', outcome: 'ok', vehicleCount: 12 },
      },
    ]);
    expect(polled).toEqual([[['job-2', 'job-1']]]);
  });
});
