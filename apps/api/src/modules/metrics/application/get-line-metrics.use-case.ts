import {
  assessBands,
  collectionGaps,
  DEPARTURE_METHOD,
  detectDepartures,
  OperatingDay,
} from '@transcendence/core';
import type { LineMetrics, LineMetricsDay, LineMetricsQuery } from '@transcendence/schemas';

import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import type { AssessedBand, CollectionData, MetricsRepository } from './ports';

export class GetLineMetrics {
  constructor(
    private readonly metrics: MetricsRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async execute(variantId: string, { from, to }: LineMetricsQuery): Promise<LineMetrics> {
    if (!(await this.metrics.variantExists(variantId))) {
      throw new LineVariantNotFoundError();
    }
    const collections = new Map(
      (await this.metrics.collections(variantId, from, to)).map((data) => [data.day, data]),
    );
    const days: LineMetricsDay[] = [];
    const last = OperatingDay.parse(to).toString();
    for (let day = OperatingDay.parse(from); day.toString() <= last; day = day.next()) {
      const data = collections.get(day.toString());
      days.push(
        data
          ? await this.dayOf(day, data)
          : { day: day.toString(), collected: false, hours: [], bands: [], gaps: [] },
      );
    }
    return { variantId, from, to, departureMethod: DEPARTURE_METHOD, days };
  }

  private async dayOf(day: OperatingDay, data: CollectionData): Promise<LineMetricsDay> {
    const end = new Date(Math.min(day.next().instantAt(0).getTime(), this.now().getTime()));
    const assessed = new Map(
      (await this.assessmentOf(day, data)).map((band) => [band.bandStartSecs, band]),
    );
    return {
      day: day.toString(),
      collected: true,
      hours: data.hours.map(({ startsAt, vehicles }) => ({
        hour: Math.floor(day.secondsOf(startsAt) / 3600),
        vehicles,
      })),
      bands: data.bands.map((band) => {
        const result = assessed.get(band.bandStartSecs);
        return {
          startSecs: band.bandStartSecs,
          endSecs: band.bandEndSecs,
          scheduledHeadwaySecs: band.scheduledHeadwaySecs,
          expectedDepartures: band.expectedCount,
          estimatedDepartures: result?.observedCount ?? null,
          maxGapSecs: result?.maxObservedGapSecs ?? null,
          coverageRatio: result?.coverageRatio ?? 0,
        };
      }),
      gaps: collectionGaps(data.attempts, day.instantAt(0), end, data.intervalSecs).map((gap) => ({
        start: gap.start.toISOString(),
        end: gap.end.toISOString(),
        cause: gap.cause,
      })),
    };
  }

  private async assessmentOf(day: OperatingDay, data: CollectionData): Promise<AssessedBand[]> {
    if (data.assessedBands.length > 0 || data.bands.length === 0 || !data.terminal) {
      return data.assessedBands;
    }
    const departures = detectDepartures(data.terminal, await this.metrics.readings(data.jobId));
    return assessBands({
      day,
      bands: data.bands,
      departures: departures.map((departure) => departure.departedAt),
      attempts: data.attempts,
      intervalSecs: data.intervalSecs,
    });
  }
}
