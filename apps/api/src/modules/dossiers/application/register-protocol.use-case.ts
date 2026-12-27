import { OperatingDay } from '@transcendence/core';
import type { ComplaintProtocol, NewComplaintProtocol } from '@transcendence/schemas';

import { DossierNotFoundError } from '../domain/dossier-not-found.error';
import { ProtocolDateError } from '../domain/protocol-date.error';
import { WaitReportNotFoundError } from '../domain/wait-report-not-found.error';
import type { DossierRepository } from './ports';

export class RegisterProtocol {
  /**
   * Receives the store of the dossiers and the clock that tells which day it is in São Paulo.
   */
  constructor(
    private readonly dossiers: DossierRepository,
    private readonly now: () => Date,
  ) {}

  /**
   * Keeps the protocol number that the person got for the dossier of their own wait, dated from the day of the wait up to today; registering the same number again returns the one already kept, with created false.
   */
  async execute(
    userId: string,
    waitReportId: string,
    protocol: NewComplaintProtocol,
  ): Promise<ComplaintProtocol> {
    const report = await this.dossiers.findWaitReport(waitReportId);
    if (!report || report.userId !== userId) {
      throw new WaitReportNotFoundError();
    }
    const dossier = await this.dossiers.findDossier(waitReportId);
    if (!dossier) {
      throw new DossierNotFoundError();
    }
    if (protocol.registeredAt > OperatingDay.containing(this.now()).toString()) {
      throw new ProtocolDateError('registered_in_future');
    }
    if (protocol.registeredAt < OperatingDay.containing(report.startedAt).toString()) {
      throw new ProtocolDateError('registered_before_wait');
    }
    return this.dossiers.saveProtocol(dossier.id, protocol);
  }
}
