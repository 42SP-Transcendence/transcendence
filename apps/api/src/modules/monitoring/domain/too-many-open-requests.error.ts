export class TooManyOpenRequestsError extends Error {
  /**
   * Signals a new monitoring request from someone who already has as many open requests as allowed.
   */
  constructor() {
    super('too_many_open_requests');
    this.name = 'TooManyOpenRequestsError';
  }
}
