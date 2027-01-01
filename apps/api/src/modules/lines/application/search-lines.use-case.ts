import type { LineSearchResult } from '@transcendence/schemas';

import type { LineRepository } from './ports';

const MAX_VARIANTS = 40;

export class SearchLines {
  /**
   * Receives the repository that searches the line variants.
   */
  constructor(private readonly lines: LineRepository) {}

  /**
   * Finds the lines whose code, name or terminals match the query, each with its directions in order, reading only the database.
   */
  async execute(query: string): Promise<LineSearchResult[]> {
    const matches = await this.lines.search(query, MAX_VARIANTS);
    const byRoute = new Map<string, LineSearchResult>();
    for (const match of matches) {
      const line = byRoute.get(match.routeId) ?? {
        routeId: match.routeId,
        longName: match.longName,
        variants: [],
      };
      line.variants.push({
        id: match.id,
        directionId: match.directionId,
        headsign: match.headsign,
      });
      byRoute.set(match.routeId, line);
    }
    return [...byRoute.values()];
  }
}
