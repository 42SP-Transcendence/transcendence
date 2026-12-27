export class ProtocolDateError extends Error {
  /**
   * Signals a registration date that has not come yet or that comes before the wait.
   */
  constructor(readonly reason: 'registered_in_future' | 'registered_before_wait') {
    super(reason);
    this.name = 'ProtocolDateError';
  }
}
