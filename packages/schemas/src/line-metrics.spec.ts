import { lineMetricsQuerySchema } from './line-metrics.js';

function errorsOf(query: unknown): string[] {
  const result = lineMetricsQuerySchema.safeParse(query);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('lineMetricsQuerySchema', () => {
  it('accepts a single day and a period of 31 days', () => {
    expect(errorsOf({ from: '2026-12-01', to: '2026-12-01' })).toEqual([]);
    expect(errorsOf({ from: '2026-12-01', to: '2026-12-31' })).toEqual([]);
  });

  it.each([
    [{ from: '2026-12-02', to: '2026-12-01' }, 'period_invalid'],
    [{ from: '2026-12-01', to: '2027-01-01' }, 'period_too_long'],
    [{ to: '2026-12-01' }, 'operating_day_required'],
    [{ from: '2026-13-01', to: '2026-12-01' }, 'operating_day_invalid'],
  ])('refuses %o', (query, code) => {
    expect(errorsOf(query)).toContain(code);
  });
});
