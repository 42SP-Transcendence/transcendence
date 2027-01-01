import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { collection, FakeMetricsRepository, VARIANT_ID } from '../test/fake-metrics.repository';
import { GetLineMetrics } from './get-line-metrics.use-case';

const NOW = () => new Date('2026-12-20T12:00:00Z');

const PERIOD = { from: '2026-12-15', to: '2026-12-16' };

describe('GetLineMetrics', () => {
  it('lists every day of the period and marks the ones without collection', async () => {
    const result = await new GetLineMetrics(new FakeMetricsRepository(), NOW).execute(
      VARIANT_ID,
      PERIOD,
    );

    expect(result.departureMethod).toBe('partida-v1');
    expect(result.days.map((day) => [day.day, day.collected])).toEqual([
      ['2026-12-15', true],
      ['2026-12-16', false],
    ]);
    expect(result.days[0]?.hours).toEqual([{ hour: 9, vehicles: 1 }]);
    expect(result.days[0]?.gaps).toEqual([
      {
        start: '2026-12-15T03:00:00.000Z',
        end: '2026-12-15T12:00:00.000Z',
        cause: 'before_collection',
      },
      { start: '2026-12-15T12:10:30.000Z', end: '2026-12-16T03:00:00.000Z', cause: 'ours' },
    ]);
  });

  it('estimates the departures of a collection not assessed yet', async () => {
    const repository = new FakeMetricsRepository();

    const result = await new GetLineMetrics(repository, NOW).execute(VARIANT_ID, PERIOD);

    expect(result.days[0]?.bands).toEqual([
      {
        startSecs: 32_400,
        endSecs: 33_000,
        scheduledHeadwaySecs: 600,
        expectedDepartures: 1,
        estimatedDepartures: 1,
        maxGapSecs: 450,
        coverageRatio: 1,
      },
    ]);
    expect(repository.readingsAsked).toEqual(['job-1']);
  });

  it('uses the stored assessment without reading positions', async () => {
    const repository = new FakeMetricsRepository([
      collection({
        assessedBands: [
          {
            bandStartSecs: 32_400,
            observedCount: null,
            maxObservedGapSecs: null,
            coverageRatio: 0.2,
          },
        ],
      }),
    ]);

    const result = await new GetLineMetrics(repository, NOW).execute(VARIANT_ID, PERIOD);

    expect(result.days[0]?.bands[0]).toMatchObject({
      estimatedDepartures: null,
      maxGapSecs: null,
      coverageRatio: 0.2,
    });
    expect(repository.readingsAsked).toEqual([]);
  });

  it('does not count the time still ahead as a gap', async () => {
    const now = () => new Date('2026-12-15T12:11:00Z');

    const result = await new GetLineMetrics(new FakeMetricsRepository(), now).execute(
      VARIANT_ID,
      PERIOD,
    );

    expect(result.days[0]?.gaps).toHaveLength(1);
  });

  it('refuses an unknown variant', async () => {
    await expect(
      new GetLineMetrics(new FakeMetricsRepository(), NOW).execute(
        '0193a6f2-7c1e-7d4b-9a3e-000000000000',
        PERIOD,
      ),
    ).rejects.toBeInstanceOf(LineVariantNotFoundError);
  });
});
