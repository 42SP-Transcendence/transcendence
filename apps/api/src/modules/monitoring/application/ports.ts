import type { OperatingDay } from '@transcendence/core';
import type { MyMonitoringRequest } from '@transcendence/schemas';

export interface MonitoringToStore {
  userId: string;
  lineVariantId: string;
  operatingDay: OperatingDay;
  intervalSecs: number;
  firstPollAt: Date;
  openFrom: OperatingDay;
  maxOpenRequests: number;
  maxActiveDirections: number;
}

export interface StoredMonitoring {
  id: string;
  collectionJobId: string;
  created: boolean;
}

export interface MonitoringRepository {
  request(monitoring: MonitoringToStore): Promise<StoredMonitoring>;
  listByUser(userId: string, limit: number): Promise<MyMonitoringRequest[]>;
  listFollowers(collectionJobId: string, userIds: string[]): Promise<string[]>;
}

export type Clock = () => Date;

export const MONITORING_REPOSITORY = Symbol('MONITORING_REPOSITORY');
