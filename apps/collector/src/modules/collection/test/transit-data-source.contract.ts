import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LineCode } from '@transcendence/core';

import { type TransitDataSource, TransitDataSourceError } from '../application/transit-data-source';
import { RECORDINGS } from './olho-vivo-recordings';

export interface SourceUnderTest {
  source: TransitDataSource;
  close?: () => Promise<void>;
}

/**
 * Declares the behaviour that every transit data source must have, run over the source that open builds on a folder of recorded answers.
 */
export function describeTransitDataSourceContract(
  name: string,
  open: (directory: string) => Promise<SourceUnderTest>,
): void {
  describe(`${name} as a TransitDataSource`, () => {
    let broken: string;
    let opened: SourceUnderTest[];

    beforeEach(async () => {
      opened = [];
      broken = await mkdtemp(join(tmpdir(), 'olho-vivo-'));
    });

    afterEach(async () => {
      await Promise.all(opened.map((item) => item.close?.()));
      await rm(broken, { recursive: true, force: true });
    });

    /**
     * Opens the source over a folder and closes it after the test.
     */
    async function sourceOver(directory = RECORDINGS): Promise<TransitDataSource> {
      const item = await open(directory);
      opened.push(item);
      return item.source;
    }

    it('returns the buses of a line variant with the clock, the latency and the raw answer', async () => {
      const source = await sourceOver();

      const snapshot = await source.positions(2506);

      expect(snapshot).toEqual({
        referenceClock: '00:18',
        vehicles: [
          {
            vehiclePrefix: '12601',
            observedAt: new Date('2026-11-06T03:17:27Z'),
            lat: -23.547621499999998,
            lon: -46.6407745,
            accessible: true,
          },
        ],
        raw: await readFile(join(RECORDINGS, 'posicao-linha-2506.json'), 'utf8'),
        latencyMs: expect.any(Number),
      });
      expect(snapshot.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('returns an empty list, not an error, when no bus was located', async () => {
      const source = await sourceOver();

      await expect(source.positions(35274)).resolves.toMatchObject({
        referenceClock: '00:18',
        vehicles: [],
      });
    });

    it('gives each requested line only its own buses from the city answer', async () => {
      const source = await sourceOver();

      const city = await source.cityPositions();

      expect(
        [34059, 34644, 2506].map((sourceId) =>
          city(sourceId).vehicles.map((vehicle) => vehicle.vehiclePrefix),
        ),
      ).toEqual([['63372', '63631'], ['47036'], []]);
      expect(
        (JSON.parse(city(34644).raw) as { l: { cl: number }[] }).l.map(({ cl }) => cl),
      ).toEqual([34644]);
    });

    it('returns both directions of the requested line type only', async () => {
      const source = await sourceOver();

      const variants = await source.lineVariants(LineCode.parse('8000-10'));

      expect(
        variants.map(({ sourceId, line, direction, ...rest }) => ({
          sourceId,
          line: line.toString(),
          direction: direction.value,
          ...rest,
        })),
      ).toEqual(
        [
          { sourceId: 1273, direction: 1 },
          { sourceId: 34041, direction: 2 },
        ].map((variant) => ({
          ...variant,
          line: '8000-10',
          circular: false,
          terminalMain: 'PÇA. RAMOS DE AZEVEDO',
          terminalSecondary: 'TERM. LAPA',
        })),
      );
    });

    it('returns no variant for a type the line does not have', async () => {
      const source = await sourceOver();

      await expect(source.lineVariants(LineCode.parse('8000-21'))).resolves.toEqual([]);
    });

    it('answers calls made at the same time', async () => {
      const source = await sourceOver();

      const [busy, empty] = await Promise.all([source.positions(2506), source.positions(35274)]);

      expect([busy.vehicles.length, empty.vehicles.length]).toEqual([1, 0]);
    });

    it('reports a query answered with 404 as collector_failed, with the status', async () => {
      const source = await sourceOver();

      const failure = source.positions(1);

      await expect(failure).rejects.toBeInstanceOf(TransitDataSourceError);
      await expect(failure).rejects.toMatchObject({ outcome: 'collector_failed', httpStatus: 404 });
    });

    it.each([
      ['a body that is not JSON', '<html>', 'source_unavailable'],
      ['a body without the vehicle list', '{"hr":"07:00"}', 'collector_failed'],
    ])('reports %s (%s) with the outcome %s', async (_case, body, outcome) => {
      await writeFile(join(broken, 'posicao-linha-2506.json'), body);
      const source = await sourceOver(broken);

      const failure = source.positions(2506);

      await expect(failure).rejects.toBeInstanceOf(TransitDataSourceError);
      await expect(failure).rejects.toMatchObject({ outcome });
    });
  });
}
