export class CollectionNotAvailableError extends Error {
  /**
   * Signals a wait with no finished collection of its line on that day to build the dossier from.
   */
  constructor(readonly reason: 'collection_not_found' | 'collection_not_finished') {
    super(reason);
    this.name = 'CollectionNotAvailableError';
  }
}
