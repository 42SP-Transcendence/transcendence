import { FakeMonitoringRepository, VARIANT_ID } from '../test/fake-monitoring.repository';
import { ListMyMonitoring } from './list-my-monitoring.use-case';
import { RequestMonitoring } from './request-monitoring.use-case';

const now = new Date('2026-12-01T15:00:00Z');

describe('ListMyMonitoring', () => {
  it('lists only the requests of the person, newest operating day first', async () => {
    const repository = new FakeMonitoringRepository();
    const request = new RequestMonitoring(repository, () => now);
    await request.execute('ana', { lineVariantId: VARIANT_ID, operatingDay: '2026-12-01' });
    await request.execute('bia', { lineVariantId: VARIANT_ID, operatingDay: '2026-12-02' });
    await request.execute('ana', { lineVariantId: VARIANT_ID, operatingDay: '2026-12-03' });

    const listed = await new ListMyMonitoring(repository).execute('ana');

    expect(listed.map((item) => [item.id, item.operatingDay, item.status])).toEqual([
      ['request-3', '2026-12-03', 'pending'],
      ['request-1', '2026-12-01', 'pending'],
    ]);
  });

  it('asks the repository for at most 50 requests', async () => {
    const repository = new FakeMonitoringRepository();

    await new ListMyMonitoring(repository).execute('ana');

    expect(repository.listLimits).toEqual([50]);
  });
});
