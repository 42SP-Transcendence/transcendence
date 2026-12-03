import { OperatingDay } from '@transcendence/core';

import { freezeSchedule, type TripCalendar, type VariantTrip } from './frozen-schedule';

const weekdays: TripCalendar = {
  monday: true,
  tuesday: true,
  wednesday: true,
  thursday: true,
  friday: true,
  saturday: true,
  sunday: false,
  startDate: '2023-10-01',
  endDate: '2027-06-01',
};

/**
 * Builds a trip of line 8000-10 towards Pça. Ramos with two hourly bands and three stops.
 */
function trip(overrides: Partial<VariantTrip> = {}): VariantTrip {
  return {
    tripId: '8000-10-0',
    calendar: weekdays,
    frequencies: [
      { startSecs: 18_000, endSecs: 21_540, headwaySecs: 720 },
      { startSecs: 14_400, endSecs: 17_940, headwaySecs: 3600 },
    ],
    stops: [
      { stopSequence: 2, stopId: 2n, arrivalOffsetSecs: 120, lat: -23.52, lon: -46.7 },
      { stopSequence: 1, stopId: 1n, arrivalOffsetSecs: 0, lat: -23.51, lon: -46.71 },
      { stopSequence: 3, stopId: 3n, arrivalOffsetSecs: 300, lat: -23.53, lon: -46.69 },
    ],
    ...overrides,
  };
}

describe('freezeSchedule', () => {
  it('copies the bands with their expected departures and the stops in route order', () => {
    const frozen = freezeSchedule(OperatingDay.parse('2026-12-03'), [trip()]);

    expect(frozen.bands).toEqual([
      { bandStartSecs: 14_400, bandEndSecs: 17_940, scheduledHeadwaySecs: 3600, expectedCount: 1 },
      { bandStartSecs: 18_000, bandEndSecs: 21_540, scheduledHeadwaySecs: 720, expectedCount: 5 },
    ]);
    expect(frozen.stopOffsets.map((stop) => stop.stopSequence)).toEqual([1, 2, 3]);
    expect(frozen.stopOffsets[0]).toEqual({
      stopSequence: 1,
      stopId: 1n,
      arrivalOffsetSecs: 0,
      lat: -23.51,
      lon: -46.71,
    });
  });

  it('freezes nothing on a weekday the service does not run', () => {
    expect(freezeSchedule(OperatingDay.parse('2026-12-06'), [trip()])).toEqual({
      bands: [],
      stopOffsets: [],
    });
  });

  it('freezes nothing outside the service dates', () => {
    expect(freezeSchedule(OperatingDay.parse('2027-06-02'), [trip()])).toEqual({
      bands: [],
      stopOffsets: [],
    });
  });

  it('uses the first running trip by id when several run on the day', () => {
    const sundayOnly = { ...weekdays, monday: false, thursday: false, sunday: true };
    const frozen = freezeSchedule(OperatingDay.parse('2026-12-03'), [
      trip({
        tripId: '8000-10-0-b',
        frequencies: [{ startSecs: 0, endSecs: 3540, headwaySecs: 600 }],
      }),
      trip({
        tripId: '8000-10-0-a',
        frequencies: [{ startSecs: 0, endSecs: 3540, headwaySecs: 900 }],
      }),
      trip({ tripId: '8000-10-0', calendar: sundayOnly }),
    ]);

    expect(frozen.bands).toEqual([
      { bandStartSecs: 0, bandEndSecs: 3540, scheduledHeadwaySecs: 900, expectedCount: 4 },
    ]);
  });

  it('keeps a stop visited twice on a circular line', () => {
    const frozen = freezeSchedule(OperatingDay.parse('2026-12-03'), [
      trip({
        stops: [
          { stopSequence: 1, stopId: 1n, arrivalOffsetSecs: 0, lat: -23.51, lon: -46.71 },
          { stopSequence: 2, stopId: 2n, arrivalOffsetSecs: 600, lat: -23.52, lon: -46.7 },
          { stopSequence: 3, stopId: 1n, arrivalOffsetSecs: 1200, lat: -23.51, lon: -46.71 },
        ],
      }),
    ]);

    expect(frozen.stopOffsets.map((stop) => [stop.stopSequence, stop.stopId])).toEqual([
      [1, 1n],
      [2, 2n],
      [3, 1n],
    ]);
  });
});
