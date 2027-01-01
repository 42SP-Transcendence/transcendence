import { CollectionDayOverError } from '@transcendence/core';

import { CollectorFullError } from '../domain/collector-full.error';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { OperatingDayTooFarError } from '../domain/operating-day-too-far.error';
import { TooManyOpenRequestsError } from '../domain/too-many-open-requests.error';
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

  it('accepts a day up to 7 days after today and refuses the next one without storing anything', async () => {
    const { repository, request } = setup();

    await expect(
      request.execute('ana', { ...input, operatingDay: '2026-12-08' }),
    ).resolves.toMatchObject({
      created: true,
    });
    await expect(
      request.execute('ana', { ...input, operatingDay: '2026-12-09' }),
    ).rejects.toBeInstanceOf(OperatingDayTooFarError);
    expect(repository.received).toHaveLength(1);
  });

  it('counts open requests from today, up to 5 per person', async () => {
    const { repository, request } = setup();
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) {
      await request.execute('ana', { ...input, operatingDay: day });
    }

    await expect(
      request.execute('ana', { ...input, operatingDay: '2026-12-06' }),
    ).rejects.toBeInstanceOf(TooManyOpenRequestsError);
    await expect(
      request.execute('bia', { ...input, operatingDay: '2026-12-06' }),
    ).resolves.toMatchObject({
      created: true,
    });
    await expect(
      request.execute('ana', { ...input, operatingDay: '2026-12-05' }),
    ).resolves.toMatchObject({
      created: false,
    });
    expect(repository.received[0]).toMatchObject({ maxOpenRequests: 5 });
    expect(repository.received[0]?.openFrom.toString()).toBe('2026-12-01');
  });

  it('refuses a new direction when the collector is full and stores nothing', async () => {
    const repository = new FakeMonitoringRepository();
    repository.jobs.set('other-variant|2026-12-01', 'job-0');
    const request = new RequestMonitoring(repository, () => now, 1);

    await expect(request.execute('ana', input)).rejects.toBeInstanceOf(CollectorFullError);
    expect(repository.requests.size).toBe(0);
    expect(repository.jobs.size).toBe(1);
  });

  it('accepts a direction that is already collected when the collector is full', async () => {
    const repository = new FakeMonitoringRepository();
    const request = new RequestMonitoring(repository, () => now, 1);
    await request.execute('ana', input);

    await expect(request.execute('bia', input)).resolves.toMatchObject({
      collectionJobId: 'job-1',
      created: true,
    });
  });

  it('does not count requests of days that are over', async () => {
    const { repository, request } = setup();
    for (const day of ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']) {
      repository.requests.set(`ana|${VARIANT_ID}|${day}`, {
        id: day,
        userId: 'ana',
        operatingDay: day,
      });
    }

    await expect(request.execute('ana', input)).resolves.toMatchObject({ created: true });
  });
});
