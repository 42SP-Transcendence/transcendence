export class ProtocolNotFoundError extends Error {
  /**
   * Tells that the user has no protocol with the id.
   */
  constructor() {
    super('protocol_not_found');
  }
}
