import { Direction, type LineCode } from '@transcendence/core';

import {
  type LineVariant,
  TransitDataSourceError,
} from '../../collection/application/transit-data-source';
import type { FoundLine } from '../domain/variant-plan';
import { SyncLineVariants } from './sync-line-variants.use-case';

const now = new Date('2026-12-01T12:00:00Z');

/**
 * Answers a line with one variant in the first direction.
 */
function variantsOf(line: LineCode, circular = false): LineVariant[] {
  return [
    {
      sourceId: 1273,
      line,
      direction: Direction.of(1),
      circular,
      terminalMain: 'PÇA. RAMOS',
      terminalSecondary: 'TERM. LAPA',
    },
  ];
}

/**
 * Builds the use case over the given routes and answers, recording the queries, the pauses and what was saved.
 */
function setup(routes: string[], answer: (routeId: string, line: LineCode) => LineVariant[]) {
  const queries: string[] = [];
  const pauses: number[] = [];
  const saved: { lines: FoundLine[]; seenAt: Date }[] = [];
  const sync = new SyncLineVariants(
    {
      busRouteIds: async () => routes,
      save: async (lines, seenAt) => {
        saved.push({ lines, seenAt });
        return { created: lines.length, updated: 0, unchanged: 0, conflicts: [] };
      },
    },
    {
      lineVariants: async (line) => {
        queries.push(line.toString());
        return answer(line.toString(), line);
      },
    },
    { now: () => now, pause: async (ms) => void pauses.push(ms) },
  );
  return { sync, queries, pauses, saved };
}

describe('SyncLineVariants', () => {
  it('queries every bus route one second apart and saves them together', async () => {
    const { sync, queries, pauses, saved } = setup(['8000-10', '9000-10'], (routeId, line) =>
      variantsOf(line, routeId === '9000-10'),
    );

    const report = await sync.execute();

    expect(queries).toEqual(['8000-10', '9000-10']);
    expect(pauses).toEqual([1000]);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.seenAt).toBe(now);
    expect(saved[0]?.lines[0]).toEqual({
      routeId: '8000-10',
      variants: [
        {
          routeId: '8000-10',
          directionId: 0,
          sourceId: 1273,
          sign: '8000',
          type: 10,
          terminalMain: 'PÇA. RAMOS',
          terminalSecondary: 'TERM. LAPA',
        },
      ],
    });
    expect(report).toMatchObject({ queried: 2, created: 2, circular: ['9000-10'], failures: [] });
  });

  it('queries only the requested lines and reports the ones missing from the GTFS', async () => {
    const { sync, queries } = setup(['8000-10', '9000-10'], (_, line) => variantsOf(line));

    const report = await sync.execute(['8000-10', '8000-10', '1234-10']);

    expect(queries).toEqual(['8000-10']);
    expect(report.failures).toEqual([
      { routeId: '1234-10', reason: 'not a bus route in the imported GTFS' },
    ]);
  });

  it('keeps going after a failed, unknown or invalid line and saves only what was found', async () => {
    const { sync, saved } = setup(['1000-10', '2000-10', '3000-10', 'linha'], (routeId, line) => {
      if (routeId === '1000-10') {
        throw new TransitDataSourceError('source_unavailable', 'HTTP 503', 503);
      }
      return routeId === '2000-10' ? [] : variantsOf(line);
    });

    const report = await sync.execute();

    expect(saved[0]?.lines.map((line) => line.routeId)).toEqual(['3000-10']);
    expect(report.notFound).toEqual(['2000-10']);
    expect(report.failures.map((failure) => failure.routeId)).toEqual(['linha', '1000-10']);
    expect(report.stopped).toBeUndefined();
  });

  it('stops at once when the token is refused, keeping what it had found', async () => {
    const { sync, queries, saved } = setup(['1000-10', '2000-10', '3000-10'], (routeId, line) => {
      if (routeId === '2000-10') {
        throw new TransitDataSourceError('auth_failed', 'token refused');
      }
      return variantsOf(line);
    });

    const report = await sync.execute();

    expect(queries).toEqual(['1000-10', '2000-10']);
    expect(saved[0]?.lines.map((line) => line.routeId)).toEqual(['1000-10']);
    expect(report.stopped).toBe('the Olho Vivo API refused the token or the session');
  });

  it('stops after five failures in a row', async () => {
    const routes = Array.from({ length: 8 }, (_, i) => `${i + 1}000-10`);
    const { sync, queries } = setup(routes, () => {
      throw new TransitDataSourceError('source_unavailable', 'timed out');
    });

    const report = await sync.execute();

    expect(queries).toHaveLength(5);
    expect(report).toMatchObject({
      requested: 8,
      queried: 5,
      stopped: '5 queries failed in a row',
    });
  });
});
