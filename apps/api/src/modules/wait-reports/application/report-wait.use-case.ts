import type { WaitReport } from '@transcendence/schemas';

import type { StoredWaitReport, WaitReportRepository } from './ports';

export class ReportWait {
  /**
   * Receives the store that keeps the wait reports.
   */
  constructor(private readonly reports: WaitReportRepository) {}

  /**
   * Stores the wait of the current user, already validated by the shared schema; the store refuses a line variant that does not exist or a stop it does not serve.
   */
  async execute(userId: string, report: WaitReport): Promise<StoredWaitReport> {
    return this.reports.create({ ...report, userId });
  }
}
