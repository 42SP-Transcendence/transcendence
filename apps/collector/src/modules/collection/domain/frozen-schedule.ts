import type { OperatingDay } from '@transcendence/core';

export type TripCalendar = {
  monday: boolean;
  tuesday: boolean;
  wednesday: boolean;
  thursday: boolean;
  friday: boolean;
  saturday: boolean;
  sunday: boolean;
  startDate: string;
  endDate: string;
};

type TripFrequency = { startSecs: number; endSecs: number; headwaySecs: number };

export type TripStop = {
  stopSequence: number;
  stopId: bigint;
  arrivalOffsetSecs: number;
  lat: number;
  lon: number;
};

export type VariantTrip = {
  tripId: string;
  calendar: TripCalendar;
  frequencies: TripFrequency[];
  stops: TripStop[];
};

type FrozenBand = {
  bandStartSecs: number;
  bandEndSecs: number;
  scheduledHeadwaySecs: number;
  expectedCount: number;
};

export type FrozenSchedule = { bands: FrozenBand[]; stopOffsets: TripStop[] };

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

/**
 * Tells whether a GTFS service runs on the day: inside its date range and on that weekday.
 */
function runsOn(calendar: TripCalendar, day: OperatingDay): boolean {
  const date = day.toString();
  const weekday = WEEKDAYS[new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay()];
  return (
    weekday !== undefined &&
    calendar.startDate <= date &&
    date <= calendar.endDate &&
    calendar[weekday]
  );
}

/**
 * Counts the departures of a frequency band: one at its start and one every headway up to its end.
 */
function expectedDepartures(frequency: TripFrequency): number {
  return Math.floor((frequency.endSecs - frequency.startSecs) / frequency.headwaySecs) + 1;
}

/**
 * Picks the trip of a line direction that runs on the day, the first by trip id, and copies its bands and stop offsets so later GTFS imports cannot change them.
 */
export function freezeSchedule(day: OperatingDay, trips: VariantTrip[]): FrozenSchedule {
  const trip = trips
    .filter((candidate) => runsOn(candidate.calendar, day))
    .sort((a, b) => (a.tripId < b.tripId ? -1 : 1))[0];
  if (!trip) {
    return { bands: [], stopOffsets: [] };
  }
  return {
    bands: [...trip.frequencies]
      .sort((a, b) => a.startSecs - b.startSecs)
      .map((frequency) => ({
        bandStartSecs: frequency.startSecs,
        bandEndSecs: frequency.endSecs,
        scheduledHeadwaySecs: frequency.headwaySecs,
        expectedCount: expectedDepartures(frequency),
      })),
    stopOffsets: [...trip.stops].sort((a, b) => a.stopSequence - b.stopSequence),
  };
}
