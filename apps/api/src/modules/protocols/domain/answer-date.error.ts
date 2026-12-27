export class AnswerDateError extends Error {
  /**
   * Tells why the date of the answer was refused.
   */
  constructor(readonly reason: 'answered_in_future' | 'answered_before_registration') {
    super(reason);
  }
}
