export class LineVariantNotFoundError extends Error {
  /**
   * Signals a monitoring request for a line variant that does not exist.
   */
  constructor() {
    super('line_variant_not_found');
    this.name = 'LineVariantNotFoundError';
  }
}
