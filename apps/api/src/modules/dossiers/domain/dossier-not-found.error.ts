export class DossierNotFoundError extends Error {
  /**
   * Signals a wait whose dossier has not been generated yet.
   */
  constructor() {
    super('dossier_not_found');
    this.name = 'DossierNotFoundError';
  }
}
