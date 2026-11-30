import { CollectionDayOverError } from '@transcendence/core';

import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { FakeMonitoringRepository, VARIANT_ID } from '../test/fake-monitoring.repository';
import { RequestMonitoring } from './request-monitoring.use-case';

const now = new Date('2026-12-01T15:00:00Z');
const input = { lineVariantId: VARIANT_ID, operatingDay: '2026-12-01' };

/**
 * Builds the use case over a fake repository, with the clock stopped at the given instant.
 */
function setup(instant = now) {
  const repository = new FakeMonitoringRepository();
  return { repository, request: new RequestMonitoring(repository, () => instant) };
}

describe('RequestMonitoring', () => {
  it('schedules today every 30 seconds, starting right away', async () => {
    const { repository, request } = setup();

    await expect(request.execute('ana', input)).resolves.toEqual({
      id: 'request-1',
      collectionJobId: 'job-1',
      ...input,
      created: true,
    });
    expect(repository.received).toEqual([
      expect.objectContaining({ userId: 'ana', intervalSecs: 30, firstPollAt: now }),
    ]);
  });

  it('waits for São Paulo midnight when the day is in the future', async () => {
    const { repository, request } = setup();

    await request.execute('ana', { ...input, operatingDay: '2026-12-02' });

    expect(repository.received[0]?.firstPollAt).toEqual(new Date('2026-12-02T03:00:00Z'));
  });

  it('reuses the request when the same person asks again', async () => {
    const { request } = setup();
    const first = await request.execute('ana', input);

    await expect(request.execute('ana', input)).resolves.toEqual({ ...first, created: false });
  });

  it('shares one collection between people, with one request each', async () => {
    const { repository, request } = setup();

    const ana = await request.execute('ana', input);
    const bia = await request.execute('bia', input);

    expect(bia.collectionJobId).toBe(ana.collectionJobId);
    expect(bia.id).not.toBe(ana.id);
    expect(bia.created).toBe(true);
    expect(repository.jobs.size).toBe(1);
  });

  it('accepts the day until São Paulo midnight and refuses it afterwards without storing anything', async () => {
    const open = setup(new Date('2026-12-02T02:59:59Z'));
    const over = setup(new Date('2026-12-02T03:00:00Z'));

    await expect(open.request.execute('ana', input)).resolves.toMatchObject({ created: true });
    await expect(over.request.execute('ana', input)).rejects.toBeInstanceOf(CollectionDayOverError);
    expect(over.repository.received).toEqual([]);
  });

  it('reports an unknown line variant', async () => {
    await expect(
      setup().request.execute('ana', {
        ...input,
        lineVariantId: '0193a6f2-7c1e-7d4b-9a3e-000000000000',
      }),
    ).rejects.toBeInstanceOf(LineVariantNotFoundError);
  });
});
