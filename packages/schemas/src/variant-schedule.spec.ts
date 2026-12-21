import { variantScheduleQuerySchema, variantScheduleSchema } from './variant-schedule.js';

describe('variantScheduleQuerySchema', () => {
  it('accepts an operating day', () => {
    expect(variantScheduleQuerySchema.parse({ day: '2026-12-21' })).toEqual({ day: '2026-12-21' });
  });

  it.each([
    [{}, 'operating_day_required'],
    [{ day: '21/12/2026' }, 'operating_day_invalid'],
  ])('rejects %p with %s', (query, code) => {
    expect(variantScheduleQuerySchema.safeParse(query).error?.issues[0]?.message).toBe(code);
  });
});

describe('variantScheduleSchema', () => {
  it('accepts the stops in order and the bands of the day', () => {
    const schedule = {
      stops: [{ stopId: '260015039', name: 'Term. Lapa', arrivalOffsetSecs: 0 }],
      bands: [{ startSecs: 14_400, endSecs: 17_940, headwaySecs: 600 }],
    };

    expect(variantScheduleSchema.parse(schedule)).toEqual(schedule);
  });

  it('rejects a band without headway', () => {
    expect(
      variantScheduleSchema.safeParse({
        stops: [],
        bands: [{ startSecs: 0, endSecs: 60, headwaySecs: 0 }],
      }).success,
    ).toBe(false);
  });
});
