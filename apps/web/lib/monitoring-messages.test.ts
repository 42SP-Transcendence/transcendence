import { describe, expect, it } from 'vitest';

import { lastAttemptLabel } from './monitoring-messages';

describe('lastAttemptLabel', () => {
  it.each([
    ['ok', 1, '1 ônibus localizado'],
    ['ok', 12, '12 ônibus localizados'],
    ['empty', 0, 'nenhum ônibus localizado'],
    ['stale', 0, 'a SPTrans devolveu posições antigas'],
    ['source_unavailable', 0, 'a SPTrans não respondeu'],
    ['auth_failed', 0, 'falha do nosso lado'],
    ['collector_failed', 0, 'falha do nosso lado'],
  ] as const)('writes %s with %i vehicles as "%s"', (outcome, vehicleCount, text) => {
    expect(
      lastAttemptLabel({ requestedAt: '2026-12-21T17:03:00.000Z', outcome, vehicleCount }),
    ).toBe(`Última consulta às 14:03: ${text}.`);
  });
});
