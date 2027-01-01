import type { MyMonitoringRequest } from '@transcendence/schemas';

import type {
  MonitoringRepository,
  MonitoringToStore,
  StoredMonitoring,
} from '../application/ports';
import { CollectorFullError } from '../domain/collector-full.error';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { TooManyOpenRequestsError } from '../domain/too-many-open-requests.error';

export const VARIANT_ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e60';

export class FakeMonitoringRepository implements MonitoringRepository {
  readonly received: MonitoringToStore[] = [];
  readonly jobs = new Map<string, string>();
  readonly requests = new Map<string, { id: string; userId: string; operatingDay: string }>();
  readonly statuses = new Map<string, MyMonitoringRequest['status']>();
  readonly lastAttempts = new Map<string, NonNullable<MyMonitoringRequest['lastAttempt']>>();
  readonly listLimits: number[] = [];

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
    const active = [...this.jobs.keys()].filter((key) => key.endsWith(`|${day}`)).length;
    if (!this.jobs.has(jobKey) && active >= monitoring.maxActiveDirections) {
      throw new CollectorFullError();
    }
    const collectionJobId = this.jobs.get(jobKey) ?? `job-${this.jobs.size + 1}`;
    this.jobs.set(jobKey, collectionJobId);
    const id = `request-${this.requests.size + 1}`;
    this.requests.set(requestKey, { id, userId: monitoring.userId, operatingDay: day });
    return { id, collectionJobId, created: true };
  }

  async listFollowers(collectionJobId: string, userIds: string[]): Promise<string[]> {
    return userIds.filter((userId) =>
      [...this.requests.keys()].some(
        (key) =>
          key.startsWith(`${userId}|`) &&
          this.jobs.get(key.slice(userId.length + 1)) === collectionJobId,
      ),
    );
  }

  /**
   * Lists the user's requests like the database would, newest operating day first, with the collection status set in statuses or pending and the last poll set in lastAttempts or null.
   */
  async listByUser(userId: string, limit: number): Promise<MyMonitoringRequest[]> {
    this.listLimits.push(limit);
    return [...this.requests.entries()]
      .filter(([, request]) => request.userId === userId)
      .map(([key, request]) => ({
        id: request.id,
        operatingDay: request.operatingDay,
        status: this.statuses.get(key.slice(key.indexOf('|') + 1)) ?? 'pending',
        routeId: '8000-10',
        directionId: 0 as const,
        headsign: 'Lapa',
        createdAt: '2026-12-01T15:00:00.000Z',
        lastAttempt: this.lastAttempts.get(key.slice(key.indexOf('|') + 1)) ?? null,
      }))
      .sort((a, b) => b.operatingDay.localeCompare(a.operatingDay))
      .slice(0, limit);
  }
}
