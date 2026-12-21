import { describe, expect, it } from 'vitest';

import { formatClock, formatElapsed, formatMinutes, headwayAt } from './wait-timing';

const schedule = {
  stops: [
    { stopId: '1', name: 'Term. Lapa', arrivalOffsetSecs: 0 },
    { stopId: '2', name: 'R. Guaicurus', arrivalOffsetSecs: 600 },
  ],
  bands: [
    { startSecs: 14_400, endSecs: 21_599, headwaySecs: 600 },
    { startSecs: 21_600, endSecs: 35_999, headwaySecs: 480 },
  ],
};

describe('headwayAt', () => {
  it('uses the band of the departure that reaches the stop at the start of the wait', () => {
    expect(headwayAt(schedule, '1', new Date('2026-12-21T09:05:00Z'))).toBe(480);
    expect(headwayAt(schedule, '2', new Date('2026-12-21T09:05:00Z'))).toBe(600);
  });

  it('answers null outside every band or for an unknown stop', () => {
    expect(headwayAt(schedule, '1', new Date('2026-12-22T02:50:00Z'))).toBeNull();
    expect(headwayAt(schedule, '9', new Date('2026-12-21T09:05:00Z'))).toBeNull();
  });
});

describe('formatElapsed', () => {
  it.each([
    [0, '00:00'],
    [425, '07:05'],
    [3729, '1:02:09'],
    [-3, '00:00'],
  ])('writes %i seconds as %s', (secs, text) => {
    expect(formatElapsed(secs)).toBe(text);
  });
});

describe('formatClock and formatMinutes', () => {
  it('writes the São Paulo time and whole minutes', () => {
    expect(formatClock(new Date('2026-12-22T03:20:00Z'))).toBe('00:20');
    expect(formatMinutes(900)).toBe('15 min');
  });
});
