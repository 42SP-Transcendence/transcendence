export class StopNotOnLineError extends Error {
  /**
   * Signals a wait report at a stop that no trip of the line variant serves.
   */
  constructor() {
    super('stop_not_on_line');
    this.name = 'StopNotOnLineError';
  }
}
