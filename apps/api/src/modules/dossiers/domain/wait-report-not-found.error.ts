export class WaitReportNotFoundError extends Error {
  /**
   * Signals a wait report that does not exist or belongs to another user.
   */
  constructor() {
    super('wait_report_not_found');
    this.name = 'WaitReportNotFoundError';
  }
}
