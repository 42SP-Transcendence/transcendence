import { describe, expect, it } from 'vitest';

import { formatClockTime, formatOperatingDay, upcomingDays } from './operating-days';

describe('upcomingDays', () => {
  it('starts on the São Paulo day, even when UTC has already turned', () => {
    expect(upcomingDays(new Date('2026-12-22T02:30:00Z'), 3)).toEqual([
      { value: '2026-12-21', label: 'Hoje, seg., 21/12' },
      { value: '2026-12-22', label: 'Amanhã, ter., 22/12' },
      { value: '2026-12-23', label: 'qua., 23/12' },
    ]);
  });

  it('crosses the turn of the year', () => {
    expect(upcomingDays(new Date('2026-12-31T15:00:00Z'), 2).map((day) => day.value)).toEqual([
      '2026-12-31',
      '2027-01-01',
    ]);
  });
});

describe('formatClockTime', () => {
  it('writes the São Paulo time of an instant', () => {
    expect(formatClockTime('2026-12-22T03:05:00.000Z')).toBe('00:05');
  });
});

describe('formatOperatingDay', () => {
  it('keeps the calendar day whatever the time zone of the browser', () => {
    expect(formatOperatingDay('2026-12-25')).toBe('sex., 25/12');
  });
});
