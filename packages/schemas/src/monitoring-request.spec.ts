import { myMonitoringRequestSchema, newMonitoringRequestSchema } from './monitoring-request.js';

const valid = {
  lineVariantId: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e60',
  operatingDay: '2026-12-01',
};

/**
 * Returns the field and code of each issue found in the given body.
 */
function issues(body: unknown): string[] {
  const result = newMonitoringRequestSchema.safeParse(body);
  return (result.error?.issues ?? []).map((issue) => `${issue.path.join('.')}:${issue.message}`);
}

describe('newMonitoringRequestSchema', () => {
  it('accepts a line variant and an operating day', () => {
    expect(newMonitoringRequestSchema.parse(valid)).toEqual(valid);
  });

  it('reports missing fields as required', () => {
    expect(issues({})).toEqual([
      'lineVariantId:line_variant_required',
      'operatingDay:operating_day_required',
    ]);
  });

  it('rejects a malformed line variant', () => {
    expect(issues({ ...valid, lineVariantId: '8000-10' })).toEqual([
      'lineVariantId:line_variant_invalid',
    ]);
  });

  it.each(['01/12/2026', '2026-02-29', '2026-12-01T00:00:00Z', '0000-01-01', 20261201])(
    'rejects the operating day %p with a single code',
    (operatingDay) => {
      expect(issues({ ...valid, operatingDay })).toEqual(['operatingDay:operating_day_invalid']);
    },
  );
});

describe('myMonitoringRequestSchema', () => {
  const request = {
    id: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e61',
    operatingDay: '2026-12-01',
    status: 'running',
    routeId: '8000-10',
    directionId: 0,
    headsign: 'Lapa',
    createdAt: '2026-12-01T15:00:00.000Z',
    lastAttempt: { requestedAt: '2026-12-01T15:30:00.000Z', outcome: 'ok', vehicleCount: 12 },
  };

  it('accepts a request of the person with the status of its collection', () => {
    expect(myMonitoringRequestSchema.parse(request)).toEqual(request);
  });

  it('accepts a collection that has not been polled yet', () => {
    expect(myMonitoringRequestSchema.safeParse({ ...request, lastAttempt: null }).success).toBe(
      true,
    );
  });

  it('rejects an unknown status', () => {
    expect(myMonitoringRequestSchema.safeParse({ ...request, status: 'cancelled' }).success).toBe(
      false,
    );
  });
});
