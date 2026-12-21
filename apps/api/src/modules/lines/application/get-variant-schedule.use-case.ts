import type { VariantSchedule } from '@transcendence/schemas';

import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import type { LineRepository } from './ports';

export class GetVariantSchedule {
  /**
   * Receives the repository that reads the line variants and their GTFS trips.
   */
  constructor(private readonly lines: LineRepository) {}

  /**
   * Returns the stops of a line direction in order and its frequency bands on the day, read from the trip the collector would freeze; the bands are empty when no trip runs that day.
   */
  async execute(variantId: string, day: string): Promise<VariantSchedule> {
    const schedule = await this.lines.schedule(variantId, day);
    if (!schedule) {
      throw new LineVariantNotFoundError();
    }
    return schedule;
  }
}
