import type {
  MonitoringRepository,
  MonitoringToStore,
  StoredMonitoring,
} from '../application/ports';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { TooManyOpenRequestsError } from '../domain/too-many-open-requests.error';

export const VARIANT_ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e60';

export class FakeMonitoringRepository implements MonitoringRepository {
  readonly received: MonitoringToStore[] = [];
  readonly jobs = new Map<string, string>();
  readonly requests = new Map<string, { id: string; userId: string; operatingDay: string }>();

  /**
   * Keeps one collection per variant and day and one request per user, variant and day, like the unique keys in the database, and refuses a new request past the user's open limit.
   */
  async request(monitoring: MonitoringToStore): Promise<StoredMonitoring> {
    this.received.push(monitoring);
    if (monitoring.lineVariantId !== VARIANT_ID) {
      throw new LineVariantNotFoundError();
    }
    const day = monitoring.operatingDay.toString();
    const jobKey = `${monitoring.lineVariantId}|${day}`;
    const requestKey = `${monitoring.userId}|${jobKey}`;
    const existing = this.requests.get(requestKey);
    if (existing) {
      return { id: existing.id, collectionJobId: this.jobs.get(jobKey) ?? '', created: false };
    }
    const open = [...this.requests.values()].filter(
      (request) =>
        request.userId === monitoring.userId &&
        request.operatingDay >= monitoring.openFrom.toString(),
    ).length;
    if (open >= monitoring.maxOpenRequests) {
      throw new TooManyOpenRequestsError();
    }
    const collectionJobId = this.jobs.get(jobKey) ?? `job-${this.jobs.size + 1}`;
    this.jobs.set(jobKey, collectionJobId);
    const id = `request-${this.requests.size + 1}`;
    this.requests.set(requestKey, { id, userId: monitoring.userId, operatingDay: day });
    return { id, collectionJobId, created: true };
  }
}
