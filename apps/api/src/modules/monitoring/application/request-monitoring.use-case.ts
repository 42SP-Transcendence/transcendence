import {
  CollectionDayOverError,
  DEFAULT_COLLECTION_INTERVAL_SECS,
  firstPollAt,
  OperatingDay,
} from '@transcendence/core';
import type { MonitoringRequest, NewMonitoringRequest } from '@transcendence/schemas';

import { OperatingDayTooFarError } from '../domain/operating-day-too-far.error';
import type { Clock, MonitoringRepository } from './ports';

const MAX_DAYS_AHEAD = 7;
const MAX_OPEN_REQUESTS = 5;

export class RequestMonitoring {
  /**
   * Receives the monitoring repository and the clock.
   */
  constructor(
    private readonly monitoring: MonitoringRepository,
    private readonly clock: Clock,
    private readonly maxActiveDirections = 150,
  ) {}

  /**
   * Asks for the monitoring of one line variant on one operating day, reusing the collection and the user's own request when they already exist; the day must be at most 7 days after today and a person may hold 5 open requests.
   */
  async execute(userId: string, input: NewMonitoringRequest): Promise<MonitoringRequest> {
    const now = this.clock();
    const operatingDay = OperatingDay.parse(input.operatingDay);
    const firstPoll = firstPollAt(operatingDay, now);
    if (firstPoll === null) {
      throw new CollectionDayOverError(operatingDay.toString());
    }
    const today = OperatingDay.containing(now);
    if (operatingDay.toString() > today.plusDays(MAX_DAYS_AHEAD).toString()) {
      throw new OperatingDayTooFarError();
    }
    const stored = await this.monitoring.request({
      userId,
      lineVariantId: input.lineVariantId,
      operatingDay,
      intervalSecs: DEFAULT_COLLECTION_INTERVAL_SECS,
      firstPollAt: firstPoll,
      openFrom: today,
      maxOpenRequests: MAX_OPEN_REQUESTS,
      maxActiveDirections: this.maxActiveDirections,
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
