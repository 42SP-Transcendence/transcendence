import {
  FakeWaitReportRepository,
  SERVED_STOP_ID,
  VARIANT_ID,
} from '../test/fake-wait-report.repository';
import { ReportWait } from './report-wait.use-case';

describe('ReportWait', () => {
  it('stores the wait for the given user', async () => {
    const repository = new FakeWaitReportRepository();
    const report = {
      lineVariantId: VARIANT_ID,
      stopId: SERVED_STOP_ID,
      startedAt: new Date('2026-12-15T21:00:00Z'),
      endedAt: new Date('2026-12-15T21:40:00Z'),
      outcome: 'gave_up' as const,
    };

    await expect(new ReportWait(repository).execute('ana', report)).resolves.toMatchObject({
      id: 'report-1',
      stopId: SERVED_STOP_ID,
    });
    expect(repository.stored).toEqual([{ ...report, userId: 'ana' }]);
  });
});
