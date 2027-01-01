export class OperatingDayTooFarError extends Error {
  /**
   * Signals a monitoring request for a day further ahead than requests may reach.
   */
  constructor() {
    super('operating_day_too_far');
    this.name = 'OperatingDayTooFarError';
  }
}
