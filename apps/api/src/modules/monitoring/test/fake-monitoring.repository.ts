import type {
  MonitoringRepository,
  MonitoringToStore,
  StoredMonitoring,
} from '../application/ports';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';

export const VARIANT_ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e60';

export class FakeMonitoringRepository implements MonitoringRepository {
  readonly received: MonitoringToStore[] = [];
  readonly jobs = new Map<string, string>();
  readonly requests = new Map<string, string>();

  /**
   * Keeps one collection per variant and day and one request per user, variant and day, like the unique keys in the database.
   */
  async request(monitoring: MonitoringToStore): Promise<StoredMonitoring> {
    this.received.push(monitoring);
    if (monitoring.lineVariantId !== VARIANT_ID) {
      throw new LineVariantNotFoundError();
    }
    const jobKey = `${monitoring.lineVariantId}|${monitoring.operatingDay.toString()}`;
    const collectionJobId = this.jobs.get(jobKey) ?? `job-${this.jobs.size + 1}`;
    this.jobs.set(jobKey, collectionJobId);
    const requestKey = `${monitoring.userId}|${jobKey}`;
    const existing = this.requests.get(requestKey);
    const id = existing ?? `request-${this.requests.size + 1}`;
    this.requests.set(requestKey, id);
    return { id, collectionJobId, created: existing === undefined };
  }
}
