import { assessBands, type PollAttempt, type ScheduledBand } from './band-assessment.js';
import type { CollectionOutcome } from './collection-outcome.js';
import { OperatingDay } from './operating-day.js';

const day = OperatingDay.parse('2026-12-10');

const band: ScheduledBand = {
  bandStartSecs: 18_000,
  bandEndSecs: 21_540,
  scheduledHeadwaySecs: 720,
  expectedCount: 5,
};

/**
 * Builds one poll every 30 seconds from the first GTFS second up to the last one, excluded.
 */
function polls(fromSecs: number, toSecs: number, outcome: CollectionOutcome = 'ok'): PollAttempt[] {
  const attempts: PollAttempt[] = [];
  for (let second = fromSecs; second < toSecs; second += 30) {
    attempts.push({ requestedAt: day.instantAt(second), outcome });
  }
  return attempts;
}

/**
 * Assesses the 05:00–05:59 band of line 8000-10 with the departures given in GTFS seconds.
 */
function assess(departureSecs: number[], attempts = polls(17_000, 22_000)) {
  const [assessment] = assessBands({
    day,
    bands: [band],
    departures: departureSecs.map((second) => day.instantAt(second)),
    attempts,
  });
  return assessment;
}

describe('assessBands', () => {
  it('finds a band compatible when every departure came on time', () => {
    expect(assess([18_000, 18_720, 19_440, 20_160, 20_880, 21_600])).toEqual({
      ...band,
      observedCount: 5,
      maxObservedGapSecs: 720,
      coverageRatio: 1,
      verdict: 'compatible',
    });
  });

  it('leaves a band the collection saw less than 70% of not estimable, without counts', () => {
    expect(assess([18_000, 18_720], polls(18_000, 19_800))).toEqual({
      ...band,
      observedCount: null,
      maxObservedGapSecs: null,
      coverageRatio: 0.508,
      verdict: 'not_estimable',
    });
  });

  it.each<CollectionOutcome>(['stale', 'source_unavailable', 'auth_failed', 'collector_failed'])(
    'does not count %s polls as seen',
    (outcome) => {
      expect(assess([18_000], polls(17_000, 22_000, outcome))).toMatchObject({
        coverageRatio: 0,
        verdict: 'not_estimable',
      });
    },
  );

  it('counts empty answers as seen, so a band with no bus is below what was scheduled', () => {
    expect(assess([], polls(17_000, 22_000, 'empty'))).toMatchObject({
      observedCount: 0,
      maxObservedGapSecs: 3540,
      coverageRatio: 1,
      verdict: 'below',
    });
  });

  it('calls for attention when the longest wait is between 1.5 and 2 times the headway', () => {
    expect(assess([18_000, 18_720, 19_440, 20_736, 21_456, 22_000])).toMatchObject({
      observedCount: 5,
      maxObservedGapSecs: 1296,
      verdict: 'attention',
    });
  });

  it('keeps the worse reading: all departures seen but one wait over twice the headway', () => {
    expect(assess([18_000, 18_060, 18_120, 18_180, 20_100])).toMatchObject({
      observedCount: 5,
      maxObservedGapSecs: 1920,
      verdict: 'below',
    });
  });

  it('keeps the worse reading: waits within twice the headway but 60% of the departures', () => {
    expect(assess([18_000, 19_440, 20_880, 21_600])).toMatchObject({
      observedCount: 3,
      maxObservedGapSecs: 1440,
      verdict: 'below',
    });
  });

  it('starts the first wait at the last departure of the previous band', () => {
    expect(assess([17_700, 18_600, 19_320, 20_040, 20_760, 21_480])).toMatchObject({
      observedCount: 5,
      maxObservedGapSecs: 900,
      verdict: 'compatible',
    });
  });

  it('leaves out a wait that crosses a stretch of 3 minutes or more the collection did not see', () => {
    const attempts = [...polls(17_000, 19_000), ...polls(19_600, 22_000)];

    expect(assess([18_000, 20_400, 21_600], attempts)).toMatchObject({
      observedCount: 2,
      maxObservedGapSecs: 1200,
      coverageRatio: 0.833,
      verdict: 'below',
    });
  });

  it('keeps a wait that crosses a single failed poll', () => {
    const attempts = [
      ...polls(17_000, 19_000),
      ...polls(19_000, 19_030, 'collector_failed'),
      ...polls(19_030, 22_000),
    ];

    expect(assess([18_000, 18_720, 20_160, 20_880, 21_600], attempts)).toMatchObject({
      observedCount: 4,
      maxObservedGapSecs: 1440,
      coverageRatio: 0.994,
      verdict: 'attention',
    });
  });

  it('assesses each band on its own, in the order given', () => {
    const night: ScheduledBand = {
      bandStartSecs: 14_400,
      bandEndSecs: 17_940,
      scheduledHeadwaySecs: 3600,
      expectedCount: 1,
    };
    const assessments = assessBands({
      day,
      bands: [night, band],
      departures: [day.instantAt(14_400)],
      attempts: polls(18_000, 22_000),
    });

    expect(assessments.map((assessment) => assessment.verdict)).toEqual(['not_estimable', 'below']);
  });
});
