export class ProtocolTakenError extends Error {
  /**
   * Signals a protocol number of the channel already registered for another dossier.
   */
  constructor() {
    super('protocol_already_registered');
    this.name = 'ProtocolTakenError';
  }
}
