import { GetLineMetrics } from '../application/get-line-metrics.use-case';
import { GetLineReport } from '../application/get-line-report.use-case';
import { FakeMetricsRepository, VARIANT_ID } from '../test/fake-metrics.repository';
import { PdfmakeReportRenderer } from './pdfmake-report.renderer';
import { coverageOf } from './report-figures';

const NOW = () => new Date('2026-12-20T12:00:00Z');

const PERIOD = { from: '2026-12-15', to: '2026-12-16' };

describe('PdfmakeReportRenderer', () => {
  it('draws a PDF from the metrics of the period', async () => {
    const repository = new FakeMetricsRepository();
    const report = new GetLineReport(
      repository,
      new GetLineMetrics(repository, NOW),
      new PdfmakeReportRenderer(),
      NOW,
    );

    const { content } = await report.execute(VARIANT_ID, PERIOD);

    expect(content.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('splits the period between covered time, gaps and days without collection', async () => {
    const metrics = await new GetLineMetrics(new FakeMetricsRepository(), NOW).execute(
      VARIANT_ID,
      PERIOD,
    );

    expect(coverageOf(metrics, NOW()).map((slice) => slice.seconds)).toEqual([
      630, 86_400, 32_400, 0, 53_370,
    ]);
  });
});
