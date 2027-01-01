import type { MyMonitoringRequest } from '@transcendence/schemas';

import type { MonitoringRepository } from './ports';

const MAX_LISTED = 50;

export class ListMyMonitoring {
  /**
   * Receives the monitoring repository.
   */
  constructor(private readonly monitoring: MonitoringRepository) {}

  /**
   * Lists the person's most recent monitoring requests, newest operating day first, each with the status of its collection.
   */
  execute(userId: string): Promise<MyMonitoringRequest[]> {
    return this.monitoring.listByUser(userId, MAX_LISTED);
  }
}
