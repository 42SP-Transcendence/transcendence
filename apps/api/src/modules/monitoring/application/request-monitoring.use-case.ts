import {
  CollectionDayOverError,
  DEFAULT_COLLECTION_INTERVAL_SECS,
  firstPollAt,
  OperatingDay,
} from '@transcendence/core';
import type { MonitoringRequest, NewMonitoringRequest } from '@transcendence/schemas';

import type { Clock, MonitoringRepository } from './ports';

export class RequestMonitoring {
  /**
   * Receives the monitoring repository and the clock.
   */
  constructor(
    private readonly monitoring: MonitoringRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * Asks for the monitoring of one line variant on one operating day, reusing the collection and the user's own request when they already exist.
   */
  async execute(userId: string, input: NewMonitoringRequest): Promise<MonitoringRequest> {
    const operatingDay = OperatingDay.parse(input.operatingDay);
    const firstPoll = firstPollAt(operatingDay, this.clock());
    if (firstPoll === null) {
      throw new CollectionDayOverError(operatingDay.toString());
    }
    const stored = await this.monitoring.request({
      userId,
      lineVariantId: input.lineVariantId,
      operatingDay,
      intervalSecs: DEFAULT_COLLECTION_INTERVAL_SECS,
      firstPollAt: firstPoll,
    });
    return {
      id: stored.id,
      collectionJobId: stored.collectionJobId,
      lineVariantId: input.lineVariantId,
      operatingDay: operatingDay.toString(),
      created: stored.created,
    };
  }
}
