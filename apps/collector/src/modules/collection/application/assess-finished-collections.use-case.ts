import {
  assessBands,
  BAND_ASSESSMENT_METHOD,
  DEPARTURE_METHOD,
  detectDepartures,
} from '@transcendence/core';

import type { BandAssessments } from './band-assessments';

export const ASSESSMENT_METHOD = `${BAND_ASSESSMENT_METHOD}+${DEPARTURE_METHOD}`;

const DEFAULT_LIMIT = 5;

export type AssessedCollection = { jobId: string; saved: number };

export class AssessFinishedCollections {
  /**
   * Receives the store that lists finished collections, loads their evidence and keeps the assessments.
   */
  constructor(private readonly assessments: BandAssessments) {}

  /**
   * Assesses up to limit finished collections not yet assessed by this method: finds the departures with partida-v1, grades each frozen band with faixa-v1 and stores the result.
   */
  async execute(limit = DEFAULT_LIMIT): Promise<AssessedCollection[]> {
    const jobIds = await this.assessments.findUnassessed(ASSESSMENT_METHOD, limit);
    const assessed: AssessedCollection[] = [];
    for (const jobId of jobIds) {
      const evidence = await this.assessments.loadEvidence(jobId);
      if (!evidence) {
        continue;
      }
      const departures = detectDepartures(evidence.terminal, evidence.readings).map(
        (departure) => departure.departedAt,
      );
      const saved = await this.assessments.save({
        jobId,
        gtfsFeedId: evidence.gtfsFeedId,
        methodVersion: ASSESSMENT_METHOD,
        assessments: assessBands({
          day: evidence.operatingDay,
          bands: evidence.bands,
          departures,
          attempts: evidence.attempts,
          intervalSecs: evidence.intervalSecs,
        }),
      });
      assessed.push({ jobId, saved });
    }
    return assessed;
  }
}
