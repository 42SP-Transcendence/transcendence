import type {
  StoredWaitReport,
  WaitReportRepository,
  WaitReportToStore,
} from '../application/ports';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { StopNotOnLineError } from '../domain/stop-not-on-line.error';

export const VARIANT_ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e60';

export const SERVED_STOP_ID = '260015039';

export class FakeWaitReportRepository implements WaitReportRepository {
  readonly stored: WaitReportToStore[] = [];

  /**
   * Knows one line variant that serves one stop, and refuses the rest like the database check does.
   */
  async create(report: WaitReportToStore): Promise<StoredWaitReport> {
    if (report.lineVariantId !== VARIANT_ID) {
      throw new LineVariantNotFoundError();
    }
    if (report.stopId !== SERVED_STOP_ID) {
      throw new StopNotOnLineError();
    }
    this.stored.push(report);
    return {
      id: `report-${this.stored.length}`,
      lineVariantId: report.lineVariantId,
      stopId: report.stopId,
      startedAt: report.startedAt,
      endedAt: report.endedAt,
      outcome: report.outcome,
      createdAt: new Date('2026-12-21T12:00:00Z'),
    };
  }
}
