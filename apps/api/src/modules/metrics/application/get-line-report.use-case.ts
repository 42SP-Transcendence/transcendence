import type { LineMetricsQuery } from '@transcendence/schemas';

import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import type { GetLineMetrics } from './get-line-metrics.use-case';
import type { MetricsRepository, ReportRenderer } from './ports';

export class GetLineReport {
  constructor(
    private readonly metrics: MetricsRepository,
    private readonly getLineMetrics: GetLineMetrics,
    private readonly renderer: ReportRenderer,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async execute(
    variantId: string,
    query: LineMetricsQuery,
  ): Promise<{ fileName: string; content: Buffer }> {
    const line = await this.metrics.findVariant(variantId);
    if (!line) {
      throw new LineVariantNotFoundError();
    }
    const metrics = await this.getLineMetrics.execute(variantId, query);
    return {
      fileName: `linha-${line.code}-${query.from}-a-${query.to}.pdf`,
      content: await this.renderer.render({ line, metrics, generatedAt: this.now() }),
    };
  }
}
