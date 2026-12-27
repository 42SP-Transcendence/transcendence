export class CollectionNotAvailableError extends Error {
  /**
   * Signals a wait whose dossier cannot be built yet or at all: no collection of its line that day, a collection still running or not yet assessed, or a stop the line does not serve.
   */
  constructor(
    readonly reason:
      | 'collection_not_found'
      | 'collection_not_finished'
      | 'assessment_pending'
      | 'stop_not_on_line',
  ) {
    super(reason);
    this.name = 'CollectionNotAvailableError';
  }
}
