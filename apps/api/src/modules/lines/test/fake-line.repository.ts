import type { VariantSchedule } from '@transcendence/schemas';

import type { LineRepository, VariantMatch } from '../application/ports';

export const LINE_8000_10: VariantMatch[] = [
  {
    id: '01a1af05-0351-76da-813f-18d7514ebacf',
    routeId: '8000-10',
    directionId: 0,
    longName: 'Term. Lapa - Pça. Ramos De Azevedo',
    headsign: 'Pça. Ramos De Azevedo',
  },
  {
    id: '01a1af05-0352-70fb-88f8-e975403c775b',
    routeId: '8000-10',
    directionId: 1,
    longName: 'Term. Lapa - Pça. Ramos De Azevedo',
    headsign: 'Term. Lapa',
  },
];

export const SCHEDULE_8000_10: VariantSchedule = {
  stops: [
    { stopId: '260015039', name: 'Term. Lapa', arrivalOffsetSecs: 0 },
    { stopId: '260015040', name: 'R. Guaicurus', arrivalOffsetSecs: 240 },
  ],
  bands: [{ startSecs: 14_400, endSecs: 17_940, headwaySecs: 600 }],
};

export class FakeLineRepository implements LineRepository {
  readonly searches: { query: string; limit: number }[] = [];
  readonly schedules: { variantId: string; day: string }[] = [];

  /**
   * Keeps the variants it answers with, already in route and direction order.
   */
  constructor(private readonly variants: VariantMatch[] = LINE_8000_10) {}

  /**
   * Answers the variants whose route starts with the query or whose name contains it, ignoring case.
   */
  async search(query: string, limit: number): Promise<VariantMatch[]> {
    this.searches.push({ query, limit });
    const needle = query.toLowerCase();
    return this.variants
      .filter(
        (variant) =>
          variant.routeId.toLowerCase().startsWith(needle) ||
          (variant.longName ?? '').toLowerCase().includes(needle),
      )
      .slice(0, limit);
  }

  /**
   * Answers the same schedule for every known variant and null for any other id.
   */
  async schedule(variantId: string, day: string): Promise<VariantSchedule | null> {
    this.schedules.push({ variantId, day });
    return this.variants.some((variant) => variant.id === variantId) ? SCHEDULE_8000_10 : null;
  }
}
