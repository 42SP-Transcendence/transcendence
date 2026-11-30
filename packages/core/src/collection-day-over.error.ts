export class CollectionDayOverError extends Error {
  /**
   * Signals a request for an operating day whose collection window has already closed.
   */
  constructor(readonly operatingDay: string) {
    super(`the collection of ${operatingDay} has already ended`);
    this.name = 'CollectionDayOverError';
  }
}
