import type { Coordinates, PollAttempt, ScheduledBand, VehicleReading } from '@transcendence/core';
import type { LineMetrics } from '@transcendence/schemas';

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

export interface VariantLabel {
  code: string;
  headsign: string;
}

export interface MetricsRepository {
  findVariant(variantId: string): Promise<VariantLabel | null>;
  collections(variantId: string, from: string, to: string): Promise<CollectionData[]>;
  readings(jobId: string): Promise<VehicleReading[]>;
}

export const METRICS_REPOSITORY = Symbol('METRICS_REPOSITORY');

export interface LineReport {
  line: VariantLabel;
  metrics: LineMetrics;
  generatedAt: Date;
}

export interface ReportRenderer {
  render(report: LineReport): Promise<Buffer>;
}

export const REPORT_RENDERER = Symbol('REPORT_RENDERER');
