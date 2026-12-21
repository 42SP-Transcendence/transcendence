export class LineVariantNotFoundError extends Error {
  /**
   * Signals a wait report for a line variant that does not exist.
   */
  constructor() {
    super('line_variant_not_found');
    this.name = 'LineVariantNotFoundError';
  }
}
