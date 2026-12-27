export class LineVariantNotFoundError extends Error {
  /**
   * Tells that no line variant has the given id.
   */
  constructor() {
    super('line variant not found');
    this.name = 'LineVariantNotFoundError';
  }
}
