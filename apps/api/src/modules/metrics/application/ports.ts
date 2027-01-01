import type { Coordinates, PollAttempt, ScheduledBand, VehicleReading } from '@transcendence/core';

export interface AssessedBand {
  bandStartSecs: number;
  observedCount: number | null;
  maxObservedGapSecs: number | null;
  coverageRatio: number;
}

export interface CollectionData {
  jobId: string;
  day: string;
  intervalSecs: number;
  terminal: Coordinates | null;
  bands: ScheduledBand[];
  assessedBands: AssessedBand[];
  attempts: PollAttempt[];
  hours: { startsAt: Date; vehicles: number }[];
}

export interface MetricsRepository {
  variantExists(variantId: string): Promise<boolean>;
  collections(variantId: string, from: string, to: string): Promise<CollectionData[]>;
  readings(jobId: string): Promise<VehicleReading[]>;
}

export const METRICS_REPOSITORY = Symbol('METRICS_REPOSITORY');
