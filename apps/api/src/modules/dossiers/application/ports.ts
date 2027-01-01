import type {
  BandVerdict,
  Dossier,
  DossierIndication,
  OperatingDay,
  PollAttempt,
  ScheduledBand,
  WaitAssessment,
  WaitStop,
} from '@transcendence/core';
import type { ComplaintProtocol, NewComplaintProtocol } from '@transcendence/schemas';

export type StoredWaitReport = {
  userId: string;
  lineVariantId: string;
  stopId: bigint;
  startedAt: Date;
  endedAt: Date;
  outcome: 'boarded' | 'gave_up';
};

type CollectionAttemptReading = {
  vehiclePrefix: string;
  observedAt: Date;
  lat: number;
  lon: number;
};

export type CollectionForWait = {
  jobId: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  intervalSecs: number;
  gtfsFeedId: number | null;
  line: { code: string; name: string; headsign: string };
  stopName: string | null;
  stops: (WaitStop & { stopSequence: number })[];
  bands: ScheduledBand[];
  attempts: (PollAttempt & { readings: CollectionAttemptReading[] })[];
  bandAssessments: {
    bandStartSecs: number;
    bandEndSecs: number;
    scheduledHeadwaySecs: number | null;
    verdict: BandVerdict;
    methodVersion: string;
    gtfsFeedId: number;
  }[];
};

export type DossierSnapshot = {
  method: string;
  assessmentMethod: string;
  wait: { stopId: string; startedAt: string; endedAt: string; outcome: 'boarded' | 'gave_up' };
  line: { code: string; name: string; headsign: string };
  stopName: string;
  assessment: SerializedAssessment;
  band: { verdict: BandVerdict; scheduledHeadwaySecs: number } | null;
  indication: DossierIndication;
  complaintSuggested: boolean;
  explanation: string;
  lai: string;
  sp156: Dossier['sp156'];
  callScript: string[] | null;
};

export type SerializedAssessment = {
  waitSecs: number;
  coverageRatio: number;
  firstObservationAt: string | null;
  gaps: { start: string; end: string; cause: WaitAssessment['gaps'][number]['cause'] }[];
  estimatedPasses: { vehiclePrefix: string; departedAt: string; estimatedAt: string }[];
  scheduledHeadwaySecs: number | null;
  initialObservation: {
    observedAt: string;
    nearestVehicle: { vehiclePrefix: string; distanceMeters: number } | null;
  } | null;
};

export type DossierToStore = {
  waitReportId: string;
  collectionJobId: string;
  methodVersion: string;
  gtfsFeedId: number;
  snapshot: DossierSnapshot;
};

export type StoredDossier = {
  id: string;
  waitReportId: string;
  createdAt: Date;
  snapshot: DossierSnapshot;
};

export type GeneratedDossier = StoredDossier & { created: boolean };

export interface DossierRepository {
  findWaitReport(waitReportId: string): Promise<StoredWaitReport | null>;
  findDossier(waitReportId: string): Promise<StoredDossier | null>;
  loadCollection(
    lineVariantId: string,
    operatingDay: OperatingDay,
    stopId: bigint,
  ): Promise<CollectionForWait | null>;
  save(dossier: DossierToStore): Promise<GeneratedDossier>;
  saveProtocol(dossierId: string, protocol: NewComplaintProtocol): Promise<ComplaintProtocol>;
}

export const DOSSIER_REPOSITORY = Symbol('DOSSIER_REPOSITORY');
