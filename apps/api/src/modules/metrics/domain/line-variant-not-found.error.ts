export class LineVariantNotFoundError extends Error {
  constructor() {
    super('line variant not found');
    this.name = 'LineVariantNotFoundError';
  }
}
