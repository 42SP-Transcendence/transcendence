import { OperatingDay } from '@transcendence/core';
import type { PrismaClient } from '@transcendence/database';

import { PrismaCollectionJobs } from './prisma-collection-jobs';

const day = OperatingDay.parse('2026-11-18');
const newCollection = {
  lineVariantId: 'variant-1',
  operatingDay: day,
  intervalSecs: 30,
  firstPollAt: new Date('2026-11-18T15:00:00Z'),
};

/**
 * Builds a repository over a Prisma double for collection jobs.
 */
function withJobs(create: () => Promise<unknown>, existingId = 'existing-job') {
  const lookups: unknown[] = [];
  const prisma = {
    collectionJob: {
      create,
      findUniqueOrThrow: (args: unknown) => {
        lookups.push(args);
        return Promise.resolve({ id: existingId });
      },
    },
  };
  return { repository: new PrismaCollectionJobs(prisma as unknown as PrismaClient), lookups };
}

/**
 * Builds a repository over a Prisma double that records the partition calls made before the transaction opens, and the attempts and positions written in it.
 */
function withTransaction() {
  const partitionDays: unknown[] = [];
  const inserted: unknown[] = [];
  const attempts: unknown[] = [];
  const notified: unknown[] = [];
  const tx = {
    $executeRaw: (_strings: TemplateStringsArray, ...values: unknown[]) => {
      notified.push(values);
      return Promise.resolve(1);
    },
    collectionAttempt: {
      create: (args: unknown) => {
        attempts.push(args);
        return Promise.resolve({ id: 7n });
      },
    },
    vehiclePosition: {
      createMany: (args: unknown) => {
        inserted.push(args);
        return Promise.resolve({ count: 0 });
      },
    },
  };
  let opened = false;
  const prisma = {
    $queryRaw: (_strings: TemplateStringsArray, ...values: unknown[]) => {
      if (opened) {
        throw new Error('partition created after the transaction opened');
      }
      partitionDays.push(values[0]);
      return Promise.resolve([]);
    },
    $transaction: (work: (client: typeof tx) => Promise<void>) => {
      opened = true;
      return work(tx);
    },
  };
  return {
    repository: new PrismaCollectionJobs(prisma as unknown as PrismaClient),
    partitionDays,
    inserted,
    attempts,
    notified,
  };
}

type ClaimRow = {
  jobId: string;
  sourceId: number;
  starting: boolean;
  routeId: string;
  directionId: number;
  operatingDay: string;
};

const snapshotTrip = {
  routeId: '8000-10',
  directionId: 0,
  tripId: '8000-10-0',
  calendar: {
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: true,
    sunday: false,
    startDate: '2023-10-01',
    endDate: '2027-06-01',
  },
  frequencies: [{ startSecs: 18_000, endSecs: 21_540, headwaySecs: 720 }],
  stops: [
    { stopSequence: 1, stopId: '440015148', arrivalOffsetSecs: 0, lat: -23.52, lon: -46.7 },
    { stopSequence: 2, stopId: '440015149', arrivalOffsetSecs: 90, lat: -23.53, lon: -46.69 },
  ],
};

/**
 * Builds a repository over a Prisma double whose transaction answers the claim, then the schedule snapshot, and records every write.
 */
function withClaim(rows: ClaimRow[], snapshot: { feedId: number | null; trips: unknown[] }) {
  const queries: string[] = [];
  const feedUpdates: unknown[] = [];
  const bands: unknown[] = [];
  const stops: unknown[] = [];
  const notified: unknown[] = [];
  const tx = {
    $executeRaw: (_strings: TemplateStringsArray, ...values: unknown[]) => {
      notified.push(values);
      return Promise.resolve(1);
    },
    $queryRaw: (strings: TemplateStringsArray) => {
      queries.push(strings.join('?'));
      return Promise.resolve(queries.length === 1 ? rows : [snapshot]);
    },
    collectionJob: {
      updateMany: (args: unknown) => {
        feedUpdates.push(args);
        return Promise.resolve({ count: 1 });
      },
    },
    scheduledBand: {
      createMany: (args: unknown) => {
        bands.push(args);
        return Promise.resolve({ count: 1 });
      },
    },
    scheduledStopOffset: {
      createMany: (args: unknown) => {
        stops.push(args);
        return Promise.resolve({ count: 1 });
      },
    },
  };
  const prisma = { $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) };
  return {
    repository: new PrismaCollectionJobs(prisma as unknown as PrismaClient),
    queries,
    feedUpdates,
    bands,
    stops,
    notified,
  };
}

describe('PrismaCollectionJobs', () => {
  it('creates the job of a line direction and day with its first poll', async () => {
    let data: unknown;
    const { repository } = withJobs((args?: unknown) => {
      data = args;
      return Promise.resolve({ id: 'new-job' });
    });

    await expect(repository.schedule(newCollection)).resolves.toEqual({
      jobId: 'new-job',
      created: true,
    });
    expect(data).toMatchObject({
      data: {
        lineVariantId: 'variant-1',
        operatingDay: new Date('2026-11-18T00:00:00Z'),
        intervalSecs: 30,
        nextPollAt: newCollection.firstPollAt,
      },
    });
  });

  it('returns the existing job when the unique key already exists', async () => {
    const { repository, lookups } = withJobs(() => Promise.reject({ code: 'P2002' }));

    await expect(repository.schedule(newCollection)).resolves.toEqual({
      jobId: 'existing-job',
      created: false,
    });
    expect(lookups).toEqual([
      {
        where: {
          lineVariantId_operatingDay: {
            lineVariantId: 'variant-1',
            operatingDay: new Date('2026-11-18T00:00:00Z'),
          },
        },
        select: { id: true },
      },
    ]);
  });

  it('does not hide other database errors', async () => {
    const { repository } = withJobs(() => Promise.reject(new Error('connection lost')));

    await expect(repository.schedule(newCollection)).rejects.toThrow('connection lost');
  });

  it('ensures the partition of every São Paulo day in the batch before the transaction that writes the attempt', async () => {
    const { repository, partitionDays, inserted, attempts } = withTransaction();

    await repository.recordAttempt({
      jobId: 'job-1',
      requestedAt: new Date('2026-11-19T03:00:10Z'),
      outcome: 'ok',
      httpStatus: 200,
      latencyMs: 90,
      referenceClock: '00:00',
      raw: '{"hr":"00:00"}',
      positions: [
        {
          vehiclePrefix: '1',
          observedAt: new Date('2026-11-19T02:59:50Z'),
          lat: 0,
          lon: 0,
          accessible: true,
        },
        {
          vehiclePrefix: '2',
          observedAt: new Date('2026-11-19T03:00:05Z'),
          lat: 0,
          lon: 0,
          accessible: false,
        },
      ],
    });

    expect(partitionDays).toEqual(['2026-11-18', '2026-11-19']);
    expect(attempts).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({ vehicleCount: 2, rawResponse: { hr: '00:00' } }),
      }),
    ]);
    expect(inserted).toEqual([
      expect.objectContaining({
        skipDuplicates: true,
        data: [
          expect.objectContaining({ attemptId: 7n, vehiclePrefix: '1' }),
          expect.objectContaining({ attemptId: 7n, vehiclePrefix: '2' }),
        ],
      }),
    ]);
  });

  it('records a failed attempt without touching positions', async () => {
    const { repository, partitionDays, inserted, attempts, notified } = withTransaction();

    await repository.recordAttempt({
      jobId: 'job-1',
      requestedAt: new Date('2026-11-18T15:00:00Z'),
      outcome: 'collector_failed',
      httpStatus: 503,
      latencyMs: 4000,
      positions: [],
    });

    expect(attempts).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({
          outcome: 'collector_failed',
          httpStatus: 503,
          vehicleCount: 0,
        }),
      }),
    ]);
    expect(partitionDays).toEqual([]);
    expect(inserted).toEqual([]);
    expect(notified).toEqual([['collection_changed', 'job-1']]);
  });

  it('freezes the feed, bands and stop offsets of a job claimed for the first time', async () => {
    const { repository, queries, feedUpdates, bands, stops, notified } = withClaim(
      [
        {
          jobId: 'job-1',
          sourceId: 1273,
          starting: true,
          routeId: '8000-10',
          directionId: 0,
          operatingDay: '2026-12-03',
        },
      ],
      {
        feedId: 4,
        trips: [snapshotTrip, { ...snapshotTrip, directionId: 1, tripId: '8000-10-1' }],
      },
    );

    await expect(repository.claimDue(new Date('2026-12-03T12:00:00Z'), 5)).resolves.toEqual([
      { jobId: 'job-1', sourceId: 1273 },
    ]);
    expect(queries).toHaveLength(2);
    expect(notified).toEqual([['collection_changed', 'job-1']]);
    expect(feedUpdates).toEqual([{ where: { id: { in: ['job-1'] } }, data: { gtfsFeedId: 4 } }]);
    expect(bands).toEqual([
      {
        data: [
          {
            jobId: 'job-1',
            bandStartSecs: 18_000,
            bandEndSecs: 21_540,
            scheduledHeadwaySecs: 720,
            expectedCount: 5,
          },
        ],
      },
    ]);
    expect(stops).toEqual([
      {
        data: [
          {
            jobId: 'job-1',
            stopSequence: 1,
            stopId: 440015148n,
            arrivalOffsetSecs: 0,
            lat: -23.52,
            lon: -46.7,
          },
          {
            jobId: 'job-1',
            stopSequence: 2,
            stopId: 440015149n,
            arrivalOffsetSecs: 90,
            lat: -23.53,
            lon: -46.69,
          },
        ],
      },
    ]);
  });

  it('keeps the frozen schedule of a job already running, even after a new GTFS import', async () => {
    const { repository, queries, feedUpdates, bands, stops, notified } = withClaim(
      [
        {
          jobId: 'job-1',
          sourceId: 1273,
          starting: false,
          routeId: '8000-10',
          directionId: 0,
          operatingDay: '2026-12-03',
        },
      ],
      { feedId: 5, trips: [snapshotTrip] },
    );

    await expect(repository.claimDue(new Date('2026-12-03T12:00:30Z'), 5)).resolves.toEqual([
      { jobId: 'job-1', sourceId: 1273 },
    ]);
    expect(queries).toHaveLength(1);
    expect(notified).toEqual([]);
    expect(feedUpdates).toEqual([]);
    expect(bands).toEqual([]);
    expect(stops).toEqual([]);
  });

  it('starts a job without a schedule when no feed was imported', async () => {
    const { repository, feedUpdates, bands, stops } = withClaim(
      [
        {
          jobId: 'job-1',
          sourceId: 1273,
          starting: true,
          routeId: '8000-10',
          directionId: 0,
          operatingDay: '2026-12-03',
        },
      ],
      { feedId: null, trips: [] },
    );

    await expect(repository.claimDue(new Date('2026-12-03T12:00:00Z'), 5)).resolves.toEqual([
      { jobId: 'job-1', sourceId: 1273 },
    ]);
    expect(feedUpdates).toEqual([]);
    expect(bands).toEqual([]);
    expect(stops).toEqual([]);
  });
});
