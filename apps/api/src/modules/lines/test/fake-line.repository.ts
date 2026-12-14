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

export class FakeLineRepository implements LineRepository {
  readonly searches: { query: string; limit: number }[] = [];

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
}
