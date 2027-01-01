import type { PollAttempt } from './band-assessment.js';
import { OperatingDay } from './operating-day.js';
import { assessWait, collectionGaps, type WaitAssessmentInput } from './wait-assessment.js';

const day = OperatingDay.parse('2026-12-10');
const stop = { stopId: 7n, arrivalOffsetSecs: 300, lat: -23.5, lon: -46.7 };

/**
 * Builds the input of a wait at stop 7 from 05:10 to 05:30, with no collection unless given.
 */
function input(overrides: Partial<WaitAssessmentInput> = {}): WaitAssessmentInput {
  return {
    day,
    wait: { stopId: 7n, startedAt: day.instantAt(18_600), endedAt: day.instantAt(19_800) },
    stops: [stop],
    bands: [],
    departures: [],
    attempts: [],
    initialReadings: [],
    ...overrides,
  };
}

/**
 * Builds one valid poll every 30 seconds from the first GTFS second up to the last one, excluded.
 */
function polls(fromSecs: number, toSecs: number): PollAttempt[] {
  const attempts: PollAttempt[] = [];
  for (let second = fromSecs; second < toSecs; second += 30) {
    attempts.push({ requestedAt: day.instantAt(second), outcome: 'ok' });
  }
  return attempts;
}

describe('assessWait', () => {
  it('leaves a wait with no collection at all not estimable, with no observation', () => {
    expect(assessWait(input())).toEqual({
      waitSecs: 1200,
      coverageRatio: 0,
      firstObservationAt: null,
      gaps: [
        { start: day.instantAt(18_600), end: day.instantAt(19_800), cause: 'before_collection' },
      ],
      estimatedPasses: [],
      scheduledHeadwaySecs: null,
      initialObservation: null,
    });
  });

  it('blames us for a stretch where the collector stopped polling', () => {
    expect(assessWait(input({ attempts: polls(18_000, 19_200) })).gaps).toEqual([
      { start: day.instantAt(19_200), end: day.instantAt(19_800), cause: 'ours' },
    ]);
  });

  it('estimates every pass of a stop visited twice on a circular line', () => {
    const result = assessWait(
      input({
        stops: [stop, { ...stop, arrivalOffsetSecs: 1200 }],
        departures: [{ vehiclePrefix: 'v1', departedAt: day.instantAt(18_000) }],
        attempts: polls(17_400, 20_400),
      }),
    );

    expect(result.estimatedPasses.map((pass) => day.secondsOf(pass.estimatedAt))).toEqual([19_200]);
  });

  it('reports an empty first answer as an observation with no bus on the line', () => {
    const result = assessWait(input({ attempts: polls(18_600, 19_800) }));

    expect(result.initialObservation).toEqual({
      observedAt: day.instantAt(18_600),
      nearestVehicle: null,
    });
  });

  it('gives no pass nor observation for a stop missing from the frozen schedule', () => {
    const result = assessWait(
      input({
        stops: [{ ...stop, stopId: 8n }],
        departures: [{ vehiclePrefix: 'v1', departedAt: day.instantAt(18_900) }],
        attempts: polls(18_600, 19_800),
      }),
    );

    expect(result).toMatchObject({ estimatedPasses: [], initialObservation: null });
  });

  it('takes the scheduled headway of the band where the wait began', () => {
    const bands = [
      { bandStartSecs: 14_400, bandEndSecs: 17_940, scheduledHeadwaySecs: 3600, expectedCount: 1 },
      { bandStartSecs: 18_000, bandEndSecs: 21_540, scheduledHeadwaySecs: 720, expectedCount: 5 },
    ];

    expect(assessWait(input({ bands })).scheduledHeadwaySecs).toBe(720);
  });
});

describe('collectionGaps', () => {
  const at = (minute: number, second = 0) => new Date(Date.UTC(2026, 11, 15, 12, minute, second));
  const polls = (from: number, to: number, outcome: 'ok' | 'source_unavailable' = 'ok') =>
    Array.from({ length: (to - from) * 2 }, (_, index) => ({
      requestedAt: at(from, index * 30),
      outcome,
    }));

  it('reports only stretches of at least three minutes without data, with their causes', () => {
    const attempts = [
      ...polls(0, 5),
      ...polls(7, 10),
      ...polls(10, 14, 'source_unavailable'),
      ...polls(14, 16),
    ];

    expect(collectionGaps(attempts, at(0), at(20))).toEqual([
      { start: at(10), end: at(14), cause: 'sptrans' },
      { start: at(16), end: at(20), cause: 'ours' },
    ]);
  });

  it('reports the whole stretch when nothing was polled, and nothing for an empty stretch', () => {
    expect(collectionGaps([], at(0), at(10))).toEqual([
      { start: at(0), end: at(10), cause: 'before_collection' },
    ]);
    expect(collectionGaps([], at(10), at(0))).toEqual([]);
  });
});
