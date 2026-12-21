import type { WaitReport } from '@transcendence/schemas';

export type WaitReportToStore = WaitReport & { userId: string };

export type StoredWaitReport = {
  id: string;
  lineVariantId: string;
  stopId: string;
  startedAt: Date;
  endedAt: Date;
  outcome: WaitReport['outcome'];
  createdAt: Date;
};

export interface WaitReportRepository {
  create(report: WaitReportToStore): Promise<StoredWaitReport>;
}

export const WAIT_REPORT_REPOSITORY = Symbol('WAIT_REPORT_REPOSITORY');
