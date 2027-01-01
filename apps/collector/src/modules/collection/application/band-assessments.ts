import type {
  BandAssessment,
  Coordinates,
  OperatingDay,
  PollAttempt,
  ScheduledBand,
  VehicleReading,
} from '@transcendence/core';

export type CollectionEvidence = {
  jobId: string;
  operatingDay: OperatingDay;
  intervalSecs: number;
  gtfsFeedId: number;
  terminal: Coordinates;
  bands: ScheduledBand[];
  attempts: PollAttempt[];
  readings: VehicleReading[];
};

export type AssessmentRecord = {
  jobId: string;
  gtfsFeedId: number;
  methodVersion: string;
  assessments: BandAssessment[];
};

export interface BandAssessments {
  findUnassessed(methodVersion: string, limit: number): Promise<string[]>;
  loadEvidence(jobId: string): Promise<CollectionEvidence | null>;
  save(record: AssessmentRecord): Promise<number>;
}

export const BAND_ASSESSMENTS = Symbol('BAND_ASSESSMENTS');
