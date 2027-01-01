const SAO_PAULO_TIME_ZONE = 'America/Sao_Paulo';
const DAY_MS = 86_400_000;

const isoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: SAO_PAULO_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const shortDay = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
});

const clockTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone: SAO_PAULO_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface DayOption {
  value: string;
  label: string;
}

/**
 * Writes an operating day in the YYYY-MM-DD form as a short Portuguese date, such as "seg., 21/12".
 */
export function formatOperatingDay(day: string): string {
  return shortDay.format(new Date(`${day}T12:00:00Z`));
}

/**
 * Writes the São Paulo clock time of an ISO 8601 instant, such as "14:03".
 */
export function formatClockTime(instant: string): string {
  return clockTime.format(new Date(instant));
}

/**
 * Lists today in São Paulo and the following days that a person may ask to monitor, labelling the first two as today and tomorrow.
 */
export function upcomingDays(now: Date, count: number): DayOption[] {
  const today = new Date(`${isoDate.format(now)}T12:00:00Z`).getTime();
  return Array.from({ length: count }, (_, index) => {
    const value = new Date(today + index * DAY_MS).toISOString().slice(0, 10);
    const date = formatOperatingDay(value);
    const label = index === 0 ? `Hoje, ${date}` : index === 1 ? `Amanhã, ${date}` : date;
    return { value, label };
  });
}
