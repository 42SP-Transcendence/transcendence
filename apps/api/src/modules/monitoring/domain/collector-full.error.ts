export class CollectorFullError extends Error {
  constructor() {
    super('collector_full');
    this.name = 'CollectorFullError';
  }
}
