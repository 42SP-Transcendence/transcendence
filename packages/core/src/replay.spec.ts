import { assessBands, type PollAttempt, type ScheduledBand } from './band-assessment.js';
import type { CollectionOutcome } from './collection-outcome.js';
import { detectDepartures, type VehicleReading } from './departures.js';
import { OperatingDay } from './operating-day.js';
import { assessWait } from './wait-assessment.js';

const day = OperatingDay.parse('2026-12-10');
const terminal = { lat: -23.52, lon: -46.7 };
const METERS_PER_DEGREE = 111_195;
const stop = {
  stopId: 7n,
  arrivalOffsetSecs: 300,
  lat: terminal.lat + 2000 / METERS_PER_DEGREE,
  lon: terminal.lon,
};
const band: ScheduledBand = {
  bandStartSecs: 18_000,
  bandEndSecs: 21_540,
  scheduledHeadwaySecs: 720,
  expectedCount: 5,
};
const PLANNED_DEPARTURES = [18_000, 18_720, 19_440, 20_160, 20_880, 21_600];

type Replay = {
  attempts: PollAttempt[];
  readings: VehicleReading[];
  readingsAt: (seconds: number) => VehicleReading[];
};

/**
 * Places each bus of the day at a poll: parked 50 m from the terminal for 10 minutes before leaving, then 500 m away at departure and moving at 24 km/h for 25 minutes.
 */
function busesAt(seconds: number): VehicleReading[] {
  return PLANNED_DEPARTURES.flatMap((departure, index) => {
    const meters =
      seconds >= departure - 600 && seconds < departure
        ? 50
        : seconds >= departure && seconds < departure + 1500
          ? 500 + ((seconds - departure) * 20) / 3
          : null;
    return meters === null
      ? []
      : [
          {
            vehiclePrefix: `v${index}`,
            observedAt: day.instantAt(seconds),
            lat: terminal.lat + meters / METERS_PER_DEGREE,
            lon: terminal.lon,
          },
        ];
  });
}

/**
 * Replays a collection polling every 30 seconds: valid answers bring the buses, stale ones repeat the last positions with their old times, failed ones bring nothing.
 */
function replay(
  outcomeAt: (seconds: number) => CollectionOutcome = () => 'ok',
  fromSecs = 17_400,
  toSecs = 22_200,
): Replay {
  const attempts: PollAttempt[] = [];
  const byPoll = new Map<number, VehicleReading[]>();
  let lastFresh: VehicleReading[] = [];
  for (let second = fromSecs; second < toSecs; second += 30) {
    const outcome = outcomeAt(second);
    attempts.push({ requestedAt: day.instantAt(second), outcome });
    const readings = outcome === 'ok' ? busesAt(second) : outcome === 'stale' ? lastFresh : [];
    if (outcome === 'ok') {
      lastFresh = readings;
    }
    byPoll.set(second, readings);
  }
  return {
    attempts,
    readings: [...byPoll.values()].flat(),
    readingsAt: (seconds) => byPoll.get(seconds) ?? [],
  };
}

/**
 * Runs the whole calculation over a replay: departures, the band, and a wait at the stop 2 km from the terminal.
 */
function calculate(
  collection: Replay,
  waitFromSecs: number,
  waitToSecs: number,
  firstPollSecs: number,
) {
  const departures = detectDepartures(terminal, collection.readings);
  const [assessment] = assessBands({
    day,
    bands: [band],
    departures: departures.map((departure) => departure.departedAt),
    attempts: collection.attempts,
  });
  const wait = assessWait({
    day,
    wait: {
      stopId: 7n,
      startedAt: day.instantAt(waitFromSecs),
      endedAt: day.instantAt(waitToSecs),
    },
    stops: [{ ...stop, stopId: 1n, arrivalOffsetSecs: 0, ...terminal }, stop],
    bands: [band],
    departures,
    attempts: collection.attempts,
    initialReadings: collection.readingsAt(firstPollSecs),
  });
  return {
    departures: departures.map((departure) => day.secondsOf(departure.departedAt)),
    assessment,
    wait: {
      ...wait,
      firstObservationAt: wait.firstObservationAt && day.secondsOf(wait.firstObservationAt),
      gaps: wait.gaps.map((gap) => [day.secondsOf(gap.start), day.secondsOf(gap.end), gap.cause]),
      estimatedPasses: wait.estimatedPasses.map((pass) => day.secondsOf(pass.estimatedAt)),
    },
  };
}

describe('replay of a collection day', () => {
  it('measures a clean collection: every departure, a compatible band and the passes at the stop', () => {
    const result = calculate(replay(), 18_600, 19_800, 18_600);

    expect(result.departures).toEqual(PLANNED_DEPARTURES);
    expect(result.assessment).toMatchObject({
      observedCount: 5,
      maxObservedGapSecs: 720,
      verdict: 'compatible',
    });
    expect(result.wait).toMatchObject({
      waitSecs: 1200,
      coverageRatio: 1,
      firstObservationAt: 18_600,
      gaps: [],
      estimatedPasses: [19_020, 19_740],
      scheduledHeadwaySecs: 720,
      initialObservation: { nearestVehicle: { vehiclePrefix: 'v1', distanceMeters: 1950 } },
    });
  });

  it('turns a 20-minute SPTrans outage into an SPTrans gap and a band that is not estimable, never into missing buses', () => {
    const outage = (second: number) =>
      second >= 19_200 && second < 20_400 ? 'source_unavailable' : 'ok';
    const result = calculate(replay(outage), 18_900, 20_700, 18_900);

    expect(result.departures).toEqual([18_000, 18_720, 20_880, 21_600]);
    expect(result.assessment).toMatchObject({
      observedCount: null,
      maxObservedGapSecs: null,
      coverageRatio: 0.661,
      verdict: 'not_estimable',
    });
    expect(result.wait).toMatchObject({
      coverageRatio: 0.333,
      gaps: [[19_200, 20_400, 'sptrans']],
      estimatedPasses: [19_020],
    });
  });

  it('marks a collector failure as our gap and leaves out the wait it hides', () => {
    const failure = (second: number) =>
      second >= 19_200 && second < 19_500 ? 'collector_failed' : 'ok';
    const result = calculate(replay(failure), 18_900, 19_800, 18_900);

    expect(result.departures).toEqual([18_000, 18_720, 20_160, 20_880, 21_600]);
    expect(result.assessment).toMatchObject({
      observedCount: 4,
      maxObservedGapSecs: 720,
      coverageRatio: 0.915,
      verdict: 'attention',
    });
    expect(result.wait.gaps).toEqual([[19_200, 19_500, 'ours']]);
  });

  it('treats stale answers as an SPTrans gap and does not count their repeated positions as departures', () => {
    const stale = (second: number) => (second >= 19_800 && second < 20_040 ? 'stale' : 'ok');
    const result = calculate(replay(stale), 19_680, 20_280, 19_680);

    expect(result.departures).toEqual(PLANNED_DEPARTURES);
    expect(result.assessment).toMatchObject({
      observedCount: 5,
      coverageRatio: 0.932,
      verdict: 'compatible',
    });
    expect(result.wait.gaps).toEqual([[19_800, 20_040, 'sptrans']]);
  });

  it('leaves the stretch before the first poll not estimable and takes the first poll as the initial observation', () => {
    const result = calculate(
      replay(() => 'ok', 18_600),
      18_000,
      19_200,
      18_600,
    );

    expect(result.departures).toEqual([18_720, 19_440, 20_160, 20_880, 21_600]);
    expect(result.wait).toMatchObject({
      coverageRatio: 0.5,
      firstObservationAt: 18_600,
      gaps: [[18_000, 18_600, 'before_collection']],
      estimatedPasses: [19_020],
      initialObservation: { nearestVehicle: { vehiclePrefix: 'v1', distanceMeters: 1950 } },
    });
    expect(result.assessment).toMatchObject({ observedCount: 4, verdict: 'compatible' });
  });
});
