import {
  CollectionDayOverError,
  DEFAULT_COLLECTION_INTERVAL_SECS,
  firstPollAt,
  type OperatingDay,
} from '@transcendence/core';

import type { CollectionJobs, ScheduledCollection } from './collection-jobs';

export class RequestCollection {
  /**
   * Receives the collection jobs, which are both the queue and the idempotency record.
   */
  constructor(private readonly jobs: CollectionJobs) {}

  /**
   * Schedules the collection of one line direction on one operating day, reusing the existing one when someone already asked for it.
   */
  async execute(
    lineVariantId: string,
    operatingDay: OperatingDay,
    now: Date,
  ): Promise<ScheduledCollection> {
    const firstPoll = firstPollAt(operatingDay, now);
    if (firstPoll === null) {
      throw new CollectionDayOverError(operatingDay.toString());
    }
    return this.jobs.schedule({
      lineVariantId,
      operatingDay,
      intervalSecs: DEFAULT_COLLECTION_INTERVAL_SECS,
      firstPollAt: firstPoll,
    });
  }
}
