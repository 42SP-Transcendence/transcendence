import type { PollAttempt, ScheduledBand } from './band-assessment.js';
import type { CollectionOutcome } from './collection-outcome.js';
import { DEFAULT_COLLECTION_INTERVAL_SECS } from './collection-window.js';
import {
  type Coordinates,
  type Departure,
  distanceMeters,
  type VehicleReading,
} from './departures.js';
import type { OperatingDay } from './operating-day.js';

export type GapCause = 'before_collection' | 'sptrans' | 'ours';

export type WaitStop = Coordinates & { stopId: bigint; arrivalOffsetSecs: number };

export type WaitGap = { start: Date; end: Date; cause: GapCause };

export type EstimatedPass = { vehiclePrefix: string; departedAt: Date; estimatedAt: Date };

export type InitialObservation = {
  observedAt: Date;
  nearestVehicle: { vehiclePrefix: string; distanceMeters: number } | null;
};

export type WaitAssessment = {
  waitSecs: number;
  coverageRatio: number;
  firstObservationAt: Date | null;
  gaps: WaitGap[];
  estimatedPasses: EstimatedPass[];
  scheduledHeadwaySecs: number | null;
  initialObservation: InitialObservation | null;
};

export type WaitAssessmentInput = {
  day: OperatingDay;
  wait: { stopId: bigint; startedAt: Date; endedAt: Date };
  stops: WaitStop[];
  bands: ScheduledBand[];
  departures: Departure[];
  attempts: PollAttempt[];
  initialReadings: VehicleReading[];
  intervalSecs?: number;
};

type SegmentKind = 'covered' | GapCause;

const MIN_GAP_SECS = 180;

type Segment = { start: number; end: number; kind: SegmentKind };

const KIND_BY_OUTCOME: Record<CollectionOutcome, SegmentKind> = {
  ok: 'covered',
  empty: 'covered',
  stale: 'sptrans',
  source_unavailable: 'sptrans',
  auth_failed: 'ours',
  collector_failed: 'ours',
};

/**
 * Splits a stretch of time by what the collection knew of it: seen, missing through SPTrans, missing through us, or before the first poll; each poll speaks for one interval or until the next poll.
 */
function timeline(
  attempts: PollAttempt[],
  intervalMs: number,
  from: number,
  to: number,
): Segment[] {
  const segments: Segment[] = [];
  const push = (start: number, end: number, kind: SegmentKind) => {
    const clippedStart = Math.max(start, from);
    const clippedEnd = Math.min(end, to);
    if (clippedStart >= clippedEnd) {
      return;
    }
    const last = segments.at(-1);
    if (last && last.kind === kind && last.end === clippedStart) {
      last.end = clippedEnd;
    } else {
      segments.push({ start: clippedStart, end: clippedEnd, kind });
    }
  };
  const polls = attempts
    .map((attempt) => ({
      at: attempt.requestedAt.getTime(),
      kind: KIND_BY_OUTCOME[attempt.outcome],
    }))
    .sort((a, b) => a.at - b.at);
  const first = polls[0];
  push(from, first ? first.at : to, 'before_collection');
  polls.forEach((poll, index) => {
    const next = polls[index + 1]?.at ?? to;
    const own = Math.min(poll.at + intervalMs, next);
    push(poll.at, own, poll.kind);
    push(own, next, 'ours');
  });
  return segments;
}

/**
 * Adds each stop offset of the wait's stop to every departure and keeps the passes estimated inside the wait.
 */
function estimatedPasses(
  departures: Departure[],
  offsets: number[],
  from: number,
  to: number,
): EstimatedPass[] {
  return departures
    .flatMap((departure) =>
      offsets.map((offset) => ({
        vehiclePrefix: departure.vehiclePrefix,
        departedAt: departure.departedAt,
        estimatedAt: new Date(departure.departedAt.getTime() + offset * 1000),
      })),
    )
    .filter((pass) => pass.estimatedAt.getTime() >= from && pass.estimatedAt.getTime() <= to)
    .sort((a, b) => a.estimatedAt.getTime() - b.estimatedAt.getTime());
}

/**
 * Finds the vehicle closest to the stop in the first poll that saw the line, as an observation of what was coming.
 */
function initialObservationOf(
  stop: Coordinates | undefined,
  readings: VehicleReading[],
  observedAt: Date | null,
): InitialObservation | null {
  if (!stop || !observedAt) {
    return null;
  }
  const nearest = readings
    .map((reading) => ({
      vehiclePrefix: reading.vehiclePrefix,
      distanceMeters: Math.round(distanceMeters(stop, reading)),
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters)[0];
  return { observedAt, nearestVehicle: nearest ?? null };
}

/**
 * Crosses a reported wait with the collection of its line direction: what was seen and when, whose gap each missing stretch is, the passes estimated at the stop from the departures and the frozen offsets, and the headway scheduled when the wait began; the stretch before the first poll that saw the line is never read as no bus.
 */
export function assessWait(input: WaitAssessmentInput): WaitAssessment {
  const { day, wait, intervalSecs = DEFAULT_COLLECTION_INTERVAL_SECS } = input;
  const from = wait.startedAt.getTime();
  const to = wait.endedAt.getTime();
  const segments = timeline(input.attempts, intervalSecs * 1000, from, to);
  const covered = segments.filter((segment) => segment.kind === 'covered');
  const coveredMs = covered.reduce((total, segment) => total + segment.end - segment.start, 0);
  const firstCovered = covered[0];
  const firstObservationAt = firstCovered ? new Date(firstCovered.start) : null;
  const stopOccurrences = input.stops.filter((stop) => stop.stopId === wait.stopId);
  const startSecs = day.secondsOf(wait.startedAt);
  const band = input.bands.find(
    (candidate) => candidate.bandStartSecs <= startSecs && startSecs <= candidate.bandEndSecs,
  );
  return {
    waitSecs: Math.round((to - from) / 1000),
    coverageRatio: to > from ? Math.round((coveredMs / (to - from)) * 1000) / 1000 : 0,
    firstObservationAt,
    gaps: segments
      .filter((segment): segment is Segment & { kind: GapCause } => segment.kind !== 'covered')
      .map((segment) => ({
        start: new Date(segment.start),
        end: new Date(segment.end),
        cause: segment.kind,
      })),
    estimatedPasses: estimatedPasses(
      input.departures,
      stopOccurrences.map((stop) => stop.arrivalOffsetSecs),
      from,
      to,
    ),
    scheduledHeadwaySecs: band?.scheduledHeadwaySecs ?? null,
    initialObservation: initialObservationOf(
      stopOccurrences[0],
      input.initialReadings,
      firstObservationAt,
    ),
  };
}

export function collectionGaps(
  attempts: PollAttempt[],
  from: Date,
  to: Date,
  intervalSecs: number = DEFAULT_COLLECTION_INTERVAL_SECS,
): WaitGap[] {
  const blind = timeline(attempts, intervalSecs * 1000, from.getTime(), to.getTime()).filter(
    (segment): segment is Segment & { kind: GapCause } => segment.kind !== 'covered',
  );
  const stretches: (typeof blind)[] = [];
  for (const segment of blind) {
    const stretch = stretches.at(-1);
    if (stretch && stretch.at(-1)?.end === segment.start) {
      stretch.push(segment);
    } else {
      stretches.push([segment]);
    }
  }
  return stretches
    .filter(
      (stretch) =>
        stretch.reduce((total, segment) => total + segment.end - segment.start, 0) >=
        MIN_GAP_SECS * 1000,
    )
    .flat()
    .map((segment) => ({
      start: new Date(segment.start),
      end: new Date(segment.end),
      cause: segment.kind,
    }));
}
