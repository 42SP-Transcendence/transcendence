import type { VehicleReading } from '@transcendence/core';

import type { CollectionData, MetricsRepository, VariantLabel } from '../application/ports';

export const VARIANT_ID = '01a1af05-0351-76da-813f-18d7514ebacf';

const TERMINAL = { lat: -23.5, lon: -46.6 };

const AWAY = { lat: -23.51, lon: -46.6 };

const at = (second: number) => new Date(Date.UTC(2026, 11, 15, 12, 0, second));

export function collection(overrides: Partial<CollectionData> = {}): CollectionData {
  return {
    jobId: 'job-1',
    day: '2026-12-15',
    intervalSecs: 30,
    terminal: TERMINAL,
    bands: [
      { bandStartSecs: 32_400, bandEndSecs: 33_000, scheduledHeadwaySecs: 600, expectedCount: 1 },
    ],
    assessedBands: [],
    attempts: Array.from({ length: 21 }, (_, index) => ({
      requestedAt: at(index * 30),
      outcome: 'ok' as const,
    })),
    hours: [{ startsAt: at(0), vehicles: 1 }],
    ...overrides,
  };
}

export class FakeMetricsRepository implements MetricsRepository {
  readonly readingsAsked: string[] = [];

  constructor(private readonly data: CollectionData[] = [collection()]) {}

  async findVariant(variantId: string): Promise<VariantLabel | null> {
    return variantId === VARIANT_ID ? { code: '8000-10', headsign: 'Pça. Ramos' } : null;
  }

  async collections(_variantId: string, from: string, to: string): Promise<CollectionData[]> {
    return this.data.filter((data) => data.day >= from && data.day <= to);
  }

  async readings(jobId: string): Promise<VehicleReading[]> {
    this.readingsAsked.push(jobId);
    return [
      { vehiclePrefix: '11001', observedAt: at(60), ...TERMINAL },
      { vehiclePrefix: '11001', observedAt: at(150), ...AWAY },
    ];
  }
}
