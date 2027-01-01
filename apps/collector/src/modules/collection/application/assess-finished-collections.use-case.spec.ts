import {
  COLLECTION_ASSESSMENT_METHOD,
  OperatingDay,
  type PollAttempt,
  type VehicleReading,
} from '@transcendence/core';

import { FakeBandAssessments } from '../test/fake-band-assessments';
import { AssessFinishedCollections } from './assess-finished-collections.use-case';
import type { CollectionEvidence } from './band-assessments';

const day = OperatingDay.parse('2026-12-15');
const terminal = { lat: -23.5, lon: -46.6 };
const away = { lat: -23.51, lon: -46.6 };
const HOUR = 3600;

/**
 * Builds two readings per departure: at the terminal a minute before, then a kilometre away at the departure time.
 */
function readingsLeavingAt(seconds: number[]): VehicleReading[] {
  return seconds.flatMap((at, index) => [
    { vehiclePrefix: `bus-${index}`, observedAt: day.instantAt(at - 60), ...terminal },
    { vehiclePrefix: `bus-${index}`, observedAt: day.instantAt(at), ...away },
  ]);
}

/**
 * Builds one successful poll every thirty seconds between the two times of the day.
 */
function pollsBetween(fromSecs: number, toSecs: number): PollAttempt[] {
  const polls: PollAttempt[] = [];
  for (let at = fromSecs; at < toSecs; at += 30) {
    polls.push({ requestedAt: day.instantAt(at), outcome: 'ok' });
  }
  return polls;
}

/**
 * Builds the evidence of a collection with buses leaving every ten minutes from 5:55 to 7:05 and polls from 5:50 to 7:10.
 */
function evidence(jobId: string): CollectionEvidence {
  return {
    jobId,
    operatingDay: day,
    intervalSecs: 30,
    gtfsFeedId: 3,
    terminal,
    bands: [
      {
        bandStartSecs: 6 * HOUR,
        bandEndSecs: 7 * HOUR,
        scheduledHeadwaySecs: 600,
        expectedCount: 6,
      },
      {
        bandStartSecs: 7 * HOUR,
        bandEndSecs: 8 * HOUR,
        scheduledHeadwaySecs: 600,
        expectedCount: 6,
      },
    ],
    attempts: pollsBetween(5 * HOUR + 50 * 60, 7 * HOUR + 10 * 60),
    readings: readingsLeavingAt(
      Array.from({ length: 8 }, (_, index) => 5 * HOUR + 55 * 60 + index * 600),
    ),
  };
}

/**
 * Builds the use case over a store holding the given collections.
 */
function setup(...collections: [string, CollectionEvidence | null][]) {
  const store = new FakeBandAssessments();
  for (const [jobId, value] of collections) {
    store.evidence.set(jobId, value);
  }
  return { store, assess: new AssessFinishedCollections(store) };
}

describe('AssessFinishedCollections', () => {
  it('grades each frozen band from the departures partida-v1 finds and stores them with the feed and method', async () => {
    const { store, assess } = setup(['job-1', evidence('job-1')]);

    await expect(assess.execute()).resolves.toEqual([{ jobId: 'job-1', saved: 2 }]);

    expect(store.saved).toEqual([
      {
        jobId: 'job-1',
        gtfsFeedId: 3,
        methodVersion: 'faixa-v1+partida-v1',
        assessments: [
          expect.objectContaining({
            bandStartSecs: 6 * HOUR,
            observedCount: 6,
            expectedCount: 6,
            maxObservedGapSecs: 600,
            coverageRatio: 1,
            verdict: 'compatible',
          }),
          expect.objectContaining({
            bandStartSecs: 7 * HOUR,
            observedCount: null,
            maxObservedGapSecs: null,
            verdict: 'not_estimable',
          }),
        ],
      },
    ]);
  });

  it('names the method after both faixa-v1 and partida-v1', () => {
    expect(COLLECTION_ASSESSMENT_METHOD).toBe('faixa-v1+partida-v1');
  });

  it('never assesses the same collection twice by the same method', async () => {
    const { store, assess } = setup(['job-1', evidence('job-1')]);

    await assess.execute();

    await expect(assess.execute()).resolves.toEqual([]);
    expect(store.saved).toHaveLength(1);
  });

  it('asks for at most five collections per run unless told otherwise', async () => {
    const { store, assess } = setup(['job-1', evidence('job-1')], ['job-2', evidence('job-2')]);

    await assess.execute();
    await assess.execute(1);

    expect(store.lookups).toEqual([
      { methodVersion: COLLECTION_ASSESSMENT_METHOD, limit: 5 },
      { methodVersion: COLLECTION_ASSESSMENT_METHOD, limit: 1 },
    ]);
  });

  it('skips a collection whose evidence is gone and assesses the rest', async () => {
    const { store, assess } = setup(['job-1', null], ['job-2', evidence('job-2')]);

    await expect(assess.execute()).resolves.toEqual([{ jobId: 'job-2', saved: 2 }]);
    expect(store.saved.map((record) => record.jobId)).toEqual(['job-2']);
  });
});
