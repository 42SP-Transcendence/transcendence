import {
  assessWait,
  buildDossier,
  COLLECTION_ASSESSMENT_METHOD,
  detectDepartures,
  DOSSIER_METHOD,
  OperatingDay,
  type VehicleReading,
  type WaitAssessment,
} from '@transcendence/core';

import { CollectionNotAvailableError } from '../domain/collection-not-available.error';
import { WaitReportNotFoundError } from '../domain/wait-report-not-found.error';
import type {
  CollectionForWait,
  DossierRepository,
  DossierSnapshot,
  GeneratedDossier,
  SerializedAssessment,
  StoredWaitReport,
} from './ports';

const COVERED_OUTCOMES = new Set(['ok', 'empty']);

/**
 * Takes the positions of the first poll that saw the line while the wait was on, as what was coming when it began.
 */
function initialReadings(
  collection: CollectionForWait,
  report: StoredWaitReport,
): VehicleReading[] {
  const from = report.startedAt.getTime() - collection.intervalSecs * 1000;
  const to = report.endedAt.getTime();
  const attempt = collection.attempts.find(
    (candidate) =>
      COVERED_OUTCOMES.has(candidate.outcome) &&
      candidate.requestedAt.getTime() > from &&
      candidate.requestedAt.getTime() <= to,
  );
  return attempt?.readings ?? [];
}

/**
 * Writes the instants of an assessment as ISO 8601 text, as they are kept in the frozen evidence.
 */
function serialize(assessment: WaitAssessment): SerializedAssessment {
  return {
    ...assessment,
    firstObservationAt: assessment.firstObservationAt?.toISOString() ?? null,
    gaps: assessment.gaps.map((gap) => ({
      start: gap.start.toISOString(),
      end: gap.end.toISOString(),
      cause: gap.cause,
    })),
    estimatedPasses: assessment.estimatedPasses.map((pass) => ({
      vehiclePrefix: pass.vehiclePrefix,
      departedAt: pass.departedAt.toISOString(),
      estimatedAt: pass.estimatedAt.toISOString(),
    })),
    initialObservation: assessment.initialObservation && {
      observedAt: assessment.initialObservation.observedAt.toISOString(),
      nearestVehicle: assessment.initialObservation.nearestVehicle,
    },
  };
}

/**
 * Tells whether the collector will still grade the bands of this collection: it grades every finished collection with frozen bands and stops, so until its grades by the current method and feed exist, a dossier would be frozen without them.
 */
function awaitsAssessment(collection: CollectionForWait): boolean {
  return (
    collection.status === 'done' &&
    collection.bands.length > 0 &&
    collection.stops.length > 0 &&
    !collection.bandAssessments.some(
      (band) =>
        band.methodVersion === COLLECTION_ASSESSMENT_METHOD &&
        band.gtfsFeedId === collection.gtfsFeedId,
    )
  );
}

/**
 * Picks the band assessment of the collection's feed, by the current method, whose band holds the start of the wait.
 */
function bandOf(collection: CollectionForWait, day: OperatingDay, startedAt: Date) {
  const startSecs = day.secondsOf(startedAt);
  const band = collection.bandAssessments.find(
    (candidate) =>
      candidate.methodVersion === COLLECTION_ASSESSMENT_METHOD &&
      candidate.gtfsFeedId === collection.gtfsFeedId &&
      candidate.bandStartSecs <= startSecs &&
      startSecs <= candidate.bandEndSecs,
  );
  if (!band || band.scheduledHeadwaySecs === null) {
    return null;
  }
  return { verdict: band.verdict, scheduledHeadwaySecs: band.scheduledHeadwaySecs };
}

export class GenerateDossier {
  /**
   * Receives the store that reads the wait, its collection and the dossier, and keeps new dossiers.
   */
  constructor(private readonly dossiers: DossierRepository) {}

  /**
   * Returns the dossier of the user's wait, building it with dossie-v1 on the first call from the finished collection of the line on that day and freezing the evidence with the texts; later calls return the frozen one.
   */
  async execute(userId: string, waitReportId: string): Promise<GeneratedDossier> {
    const report = await this.dossiers.findWaitReport(waitReportId);
    if (!report || report.userId !== userId) {
      throw new WaitReportNotFoundError();
    }
    const existing = await this.dossiers.findDossier(waitReportId);
    if (existing) {
      return { ...existing, created: false };
    }
    const day = OperatingDay.containing(report.startedAt);
    const collection = await this.dossiers.loadCollection(report.lineVariantId, day, report.stopId);
    if (!collection || collection.gtfsFeedId === null) {
      throw new CollectionNotAvailableError('collection_not_found');
    }
    if (collection.status === 'pending' || collection.status === 'running') {
      throw new CollectionNotAvailableError('collection_not_finished');
    }
    if (!collection.stops.some((stop) => stop.stopId === report.stopId)) {
      throw new CollectionNotAvailableError('stop_not_on_line');
    }
    if (awaitsAssessment(collection)) {
      throw new CollectionNotAvailableError('assessment_pending');
    }
    const terminal = collection.stops[0];
    const readings = collection.attempts.flatMap((attempt) => attempt.readings);
    const assessment = assessWait({
      day,
      wait: { stopId: report.stopId, startedAt: report.startedAt, endedAt: report.endedAt },
      stops: collection.stops,
      bands: collection.bands,
      departures: terminal ? detectDepartures(terminal, readings) : [],
      attempts: collection.attempts,
      initialReadings: initialReadings(collection, report),
      intervalSecs: collection.intervalSecs,
    });
    const band = bandOf(collection, day, report.startedAt);
    const stopName = collection.stopName ?? `Ponto ${report.stopId.toString()}`;
    const dossier = buildDossier({
      line: collection.line,
      stopName,
      wait: { startedAt: report.startedAt, endedAt: report.endedAt, outcome: report.outcome },
      assessment,
      band,
    });
    const snapshot: DossierSnapshot = {
      method: DOSSIER_METHOD,
      assessmentMethod: COLLECTION_ASSESSMENT_METHOD,
      wait: {
        stopId: report.stopId.toString(),
        startedAt: report.startedAt.toISOString(),
        endedAt: report.endedAt.toISOString(),
        outcome: report.outcome,
      },
      line: collection.line,
      stopName,
      assessment: serialize(assessment),
      band,
      ...dossier,
    };
    return this.dossiers.save({
      waitReportId,
      collectionJobId: collection.jobId,
      methodVersion: DOSSIER_METHOD,
      gtfsFeedId: collection.gtfsFeedId,
      snapshot,
    });
  }
}
