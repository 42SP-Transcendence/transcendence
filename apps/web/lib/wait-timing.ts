import type { VariantSchedule } from '@transcendence/schemas';

const SAO_PAULO_TIME_ZONE = 'America/Sao_Paulo';

const clock = new Intl.DateTimeFormat('en-CA', {
  timeZone: SAO_PAULO_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const shortTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone: SAO_PAULO_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Returns how many seconds have passed since midnight in São Paulo at the instant.
 */
function secondsSinceMidnight(instant: Date): number {
  const parts = Object.fromEntries(
    clock.formatToParts(instant).map((part) => [part.type, Number(part.value)]),
  );
  return (parts.hour ?? 0) * 3600 + (parts.minute ?? 0) * 60 + (parts.second ?? 0);
}

/**
 * Finds the scheduled headway for a wait at a stop: the band of the departure from the first stop that would reach this stop at the start of the wait, or null when no band covers it.
 */
export function headwayAt(
  schedule: VariantSchedule,
  stopId: string,
  startedAt: Date,
): number | null {
  const stop = schedule.stops.find((candidate) => candidate.stopId === stopId);
  if (!stop) {
    return null;
  }
  const departure = secondsSinceMidnight(startedAt) - stop.arrivalOffsetSecs;
  const band = schedule.bands.find(
    (candidate) => candidate.startSecs <= departure && departure <= candidate.endSecs,
  );
  return band?.headwaySecs ?? null;
}

/**
 * Writes an elapsed time as minutes and seconds, or hours, minutes and seconds past an hour, such as 07:05 or 1:02:09.
 */
export function formatElapsed(totalSecs: number): string {
  const secs = Math.max(0, Math.floor(totalSecs));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  const seconds = secs % 60;
  const mmss = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return hours > 0 ? `${hours}:${mmss}` : mmss;
}

/**
 * Writes the São Paulo clock time of an instant, such as 23:50.
 */
export function formatClock(instant: Date): string {
  return shortTime.format(instant);
}

/**
 * Writes a headway in whole minutes, rounding a half minute up, such as "12 min".
 */
export function formatMinutes(secs: number): string {
  return `${Math.round(secs / 60)} min`;
}
