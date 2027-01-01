import type { PrismaClient } from '@transcendence/database';

import { PrismaLineRepository } from './prisma-line.repository';

/**
 * Builds a repository over a Prisma double that records the SQL and its values and answers the given rows.
 */
function setup(rows: unknown[] = []) {
  const calls: { sql: string; values: unknown[] }[] = [];
  const prisma = {
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ sql: strings.join('?'), values });
      return Promise.resolve(rows);
    },
  };
  return { repository: new PrismaLineRepository(prisma as unknown as PrismaClient), calls };
}

describe('PrismaLineRepository', () => {
  it('matches the code by its start and the names anywhere, with the limit as a value', async () => {
    const { repository, calls } = setup();

    await repository.search('8000', 40);

    expect(calls[0]?.values).toEqual(['8000%', '%8000%', '%8000%', '%8000%', 40]);
    expect(calls[0]?.sql).toContain('ORDER BY lv.route_id, lv.direction_id');
  });

  it('keeps only the directions that have a GTFS trip', async () => {
    const { repository, calls } = setup();

    await repository.search('8000', 40);

    expect(calls[0]?.sql).toContain('AND EXISTS (SELECT 1 FROM trips t');
  });

  it('escapes the LIKE wildcards typed in the query', async () => {
    const { repository, calls } = setup();

    await repository.search('50%_a\\', 40);

    expect(calls[0]?.values[0]).toBe('50\\%\\_a\\\\%');
  });

  it('maps the rows to variants', async () => {
    const { repository } = setup([
      {
        id: 'v1',
        route_id: '8000-10',
        direction_id: 1,
        long_name: 'Term. Lapa - Pça. Ramos De Azevedo',
        headsign: 'Term. Lapa',
      },
    ]);

    await expect(repository.search('8000', 40)).resolves.toEqual([
      {
        id: 'v1',
        routeId: '8000-10',
        directionId: 1,
        longName: 'Term. Lapa - Pça. Ramos De Azevedo',
        headsign: 'Term. Lapa',
      },
    ]);
  });
});

describe('PrismaLineRepository.schedule', () => {
  /**
   * Builds a repository over a Prisma double with the given variant, chosen trip, stop times and frequencies, recording the SQL values and the trips read.
   */
  function scheduleSetup({
    variant = true,
    trip = { trip_id: '8000-10-0', runs: true } as { trip_id: string; runs: boolean } | null,
  } = {}) {
    const values: unknown[][] = [];
    const read: string[] = [];
    const prisma = {
      lineVariant: { findUnique: () => Promise.resolve(variant ? { id: 'v1' } : null) },
      $queryRaw: (_strings: TemplateStringsArray, ...args: unknown[]) => {
        values.push(args);
        return Promise.resolve(trip ? [trip] : []);
      },
      stopTime: {
        findMany: (args: { where: { tripId: string } }) => {
          read.push(`stops ${args.where.tripId}`);
          return Promise.resolve([
            { stopId: 260015039n, arrivalOffsetSecs: 0, stop: { name: 'Term. Lapa' } },
            { stopId: 260015040n, arrivalOffsetSecs: 240, stop: { name: 'R. Guaicurus' } },
          ]);
        },
      },
      frequency: {
        findMany: (args: { where: { tripId: string } }) => {
          read.push(`bands ${args.where.tripId}`);
          return Promise.resolve([{ startSecs: 14_400, endSecs: 17_940, headwaySecs: 600 }]);
        },
      },
    };
    return {
      repository: new PrismaLineRepository(prisma as unknown as PrismaClient),
      values,
      read,
    };
  }

  it('reads the stops in order and the bands of the trip that runs on the day', async () => {
    const { repository, values, read } = scheduleSetup();

    await expect(repository.schedule('v1', '2026-12-21')).resolves.toEqual({
      stops: [
        { stopId: '260015039', name: 'Term. Lapa', arrivalOffsetSecs: 0 },
        { stopId: '260015040', name: 'R. Guaicurus', arrivalOffsetSecs: 240 },
      ],
      bands: [{ startSecs: 14_400, endSecs: 17_940, headwaySecs: 600 }],
    });
    expect(values[0]).toEqual(['2026-12-21', '2026-12-21', '2026-12-21', 'v1']);
    expect(read).toEqual(['stops 8000-10-0', 'bands 8000-10-0']);
  });

  it('keeps the stops but no bands when no trip runs on the day', async () => {
    const { repository, read } = scheduleSetup({ trip: { trip_id: '8000-10-0', runs: false } });

    await expect(repository.schedule('v1', '2026-12-25')).resolves.toMatchObject({ bands: [] });
    expect(read).toEqual(['stops 8000-10-0']);
  });

  it('answers empty lists when the direction has no trip', async () => {
    const { repository } = scheduleSetup({ trip: null });

    await expect(repository.schedule('v1', '2026-12-21')).resolves.toEqual({
      stops: [],
      bands: [],
    });
  });

  it('answers null for an unknown variant without reading the trips', async () => {
    const { repository, values } = scheduleSetup({ variant: false });

    await expect(repository.schedule('v1', '2026-12-21')).resolves.toBeNull();
    expect(values).toEqual([]);
  });
});
