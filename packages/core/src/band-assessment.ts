import type { CollectionOutcome } from './collection-outcome.js';
import { DEFAULT_COLLECTION_INTERVAL_SECS } from './collection-window.js';
import { DEPARTURE_METHOD } from './departures.js';
import type { OperatingDay } from './operating-day.js';

export const BAND_ASSESSMENT_METHOD = 'faixa-v1';

export const COLLECTION_ASSESSMENT_METHOD = `${BAND_ASSESSMENT_METHOD}+${DEPARTURE_METHOD}`;

const MIN_COVERAGE = 0.7;
const MAX_BLIND_SECS = 180;
const SEVERITY = ['compatible', 'attention', 'below'] as const;
const USABLE_OUTCOMES: ReadonlySet<CollectionOutcome> = new Set(['ok', 'empty']);

export type BandVerdict = (typeof SEVERITY)[number] | 'not_estimable';

export type ScheduledBand = {
  bandStartSecs: number;
  bandEndSecs: number;
  scheduledHeadwaySecs: number;
  expectedCount: number;
};

export type PollAttempt = { requestedAt: Date; outcome: CollectionOutcome };

export type BandAssessment = ScheduledBand & {
  observedCount: number | null;
  maxObservedGapSecs: number | null;
  coverageRatio: number;
  verdict: BandVerdict;
};

export type BandAssessmentInput = {
  day: OperatingDay;
  bands: ScheduledBand[];
  departures: Date[];
  attempts: PollAttempt[];
  intervalSecs?: number;
};

type Span = { start: number; end: number };

/**
 * Merges the polls that got a valid answer into the stretches of the day, in GTFS seconds, that the collection saw.
 */
function coveredSpans(day: OperatingDay, attempts: PollAttempt[], intervalSecs: number): Span[] {
  const starts = attempts
    .filter((attempt) => USABLE_OUTCOMES.has(attempt.outcome))
    .map((attempt) => day.secondsOf(attempt.requestedAt))
    .sort((a, b) => a - b);
  const spans: Span[] = [];
  for (const start of starts) {
    const last = spans.at(-1);
    if (last && start <= last.end) {
      last.end = Math.max(last.end, start + intervalSecs);
    } else {
      spans.push({ start, end: start + intervalSecs });
    }
  }
  return spans;
}

/**
 * Returns the stretches of a window that no covered stretch reaches.
 */
function blindSpans(covered: Span[], window: Span): Span[] {
  const blind: Span[] = [];
  let cursor = window.start;
  for (const span of covered) {
    if (span.start >= window.end) {
      break;
    }
    if (span.end <= cursor) {
      continue;
    }
    if (span.start > cursor) {
      blind.push({ start: cursor, end: span.start });
    }
    cursor = span.end;
  }
  if (cursor < window.end) {
    blind.push({ start: cursor, end: window.end });
  }
  return blind;
}

/**
 * Returns the share of the band the collection saw, rounded to three decimals as band_assessments stores it.
 */
function coverageOf(covered: Span[], band: ScheduledBand): number {
  const duration = band.bandEndSecs - band.bandStartSecs;
  const blind = blindSpans(covered, { start: band.bandStartSecs, end: band.bandEndSecs }).reduce(
    (total, span) => total + span.end - span.start,
    0,
  );
  return Math.round(((duration - blind) / duration) * 1000) / 1000;
}

/**
 * Returns the longest wait between departures around the band, from the last one before it to the first one after it, leaving out every wait that crosses a stretch of at least three minutes the collection did not see.
 */
function maxGapOf(covered: Span[], band: ScheduledBand, departures: number[]): number | null {
  const inside = departures.filter(
    (second) => second >= band.bandStartSecs && second <= band.bandEndSecs,
  );
  const before = departures.filter((second) => second < band.bandStartSecs).at(-1);
  const after = departures.find((second) => second > band.bandEndSecs);
  const points = [before ?? band.bandStartSecs, ...inside, after ?? band.bandEndSecs];
  const gaps = points
    .slice(1)
    .map((end, index) => ({ start: points[index] ?? end, end }))
    .filter((gap) =>
      blindSpans(covered, gap).every((blind) => blind.end - blind.start < MAX_BLIND_SECS),
    )
    .map((gap) => gap.end - gap.start);
  return gaps.length > 0 ? Math.max(...gaps) : null;
}

/**
 * Grades the band by the worse of two readings: departures seen against those expected in the stretch the collection saw, and the longest wait against the scheduled headway.
 */
function verdictOf(
  band: ScheduledBand,
  observedCount: number,
  maxGapSecs: number | null,
  coverage: number,
): BandVerdict {
  const countRatio = observedCount / (band.expectedCount * coverage);
  const byCount = countRatio >= 0.9 ? 0 : countRatio >= 0.7 ? 1 : 2;
  const headway = band.scheduledHeadwaySecs;
  const byGap =
    maxGapSecs === null || maxGapSecs <= 1.5 * headway ? 0 : maxGapSecs <= 2 * headway ? 1 : 2;
  return SEVERITY[Math.max(byCount, byGap)] ?? 'below';
}

/**
 * Compares each frozen band of a collection with the departures seen and the polls made that day; a band the collection saw less than 70% of is not estimable and gets no counts, never zero.
 */
export function assessBands(input: BandAssessmentInput): BandAssessment[] {
  const { day, bands, intervalSecs = DEFAULT_COLLECTION_INTERVAL_SECS } = input;
  const covered = coveredSpans(day, input.attempts, intervalSecs);
  const departures = input.departures
    .map((instant) => day.secondsOf(instant))
    .sort((a, b) => a - b);
  return bands.map((band) => {
    const coverageRatio = coverageOf(covered, band);
    if (coverageRatio < MIN_COVERAGE) {
      return {
        ...band,
        observedCount: null,
        maxObservedGapSecs: null,
        coverageRatio,
        verdict: 'not_estimable',
      };
    }
    const observedCount = departures.filter(
      (second) => second >= band.bandStartSecs && second <= band.bandEndSecs,
    ).length;
    const maxObservedGapSecs = maxGapOf(covered, band, departures);
    return {
      ...band,
      observedCount,
      maxObservedGapSecs,
      coverageRatio,
      verdict: verdictOf(band, observedCount, maxObservedGapSecs, coverageRatio),
    };
  });
}
