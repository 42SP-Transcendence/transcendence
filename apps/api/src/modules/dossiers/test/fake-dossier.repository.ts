import { COLLECTION_ASSESSMENT_METHOD, type OperatingDay } from '@transcendence/core';
import type { ComplaintProtocol, NewComplaintProtocol } from '@transcendence/schemas';

import type {
  CollectionForWait,
  DossierRepository,
  DossierToStore,
  GeneratedDossier,
  StoredDossier,
  StoredWaitReport,
} from '../application/ports';
import { ProtocolTakenError } from '../domain/protocol-taken.error';

export const WAIT_REPORT_ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e61';

export const OWNER_ID = 'ana';

/**
 * Builds a wait at the second stop from 18:00 to 18:40 in São Paulo on 15/12/2026, given up at the end.
 */
export function waitReport(overrides: Partial<StoredWaitReport> = {}): StoredWaitReport {
  return {
    userId: OWNER_ID,
    lineVariantId: 'variant-1',
    stopId: 2n,
    startedAt: new Date('2026-12-15T21:00:00Z'),
    endedAt: new Date('2026-12-15T21:40:00Z'),
    outcome: 'gave_up',
    ...overrides,
  };
}

/**
 * Builds a finished collection polled every minute from 17:55 to 18:44, with a bus leaving the terminal at 18:06 and reaching the second stop 10 minutes later, and the 18:00 band graded below.
 */
export function collection(overrides: Partial<CollectionForWait> = {}): CollectionForWait {
  const terminal = { lat: -23.5, lon: -46.6 };
  const away = { lat: -23.51, lon: -46.6 };
  const attempts = Array.from({ length: 50 }, (_, index) => {
    const requestedAt = new Date(Date.parse('2026-12-15T20:55:00Z') + index * 60_000);
    const position = index <= 10 ? terminal : away;
    return {
      requestedAt,
      outcome: 'ok' as const,
      readings: [{ vehiclePrefix: '11001', observedAt: requestedAt, ...position }],
    };
  });
  return {
    jobId: 'job-1',
    status: 'done',
    intervalSecs: 60,
    gtfsFeedId: 7,
    line: {
      code: '8000-10',
      name: 'Pça. Ramos De Azevedo – Term. Lapa',
      headsign: 'Pça. Ramos De Azevedo',
    },
    stopName: 'Av. Francisco Matarazzo, 1000',
    stops: [
      { stopSequence: 1, stopId: 1n, arrivalOffsetSecs: 0, ...terminal },
      { stopSequence: 2, stopId: 2n, arrivalOffsetSecs: 600, ...away },
    ],
    bands: [
      { bandStartSecs: 64_800, bandEndSecs: 68_399, scheduledHeadwaySecs: 600, expectedCount: 6 },
    ],
    attempts,
    bandAssessments: [
      {
        bandStartSecs: 64_800,
        bandEndSecs: 68_399,
        scheduledHeadwaySecs: 600,
        verdict: 'below',
        methodVersion: COLLECTION_ASSESSMENT_METHOD,
        gtfsFeedId: 7,
      },
    ],
    ...overrides,
  };
}

export class FakeDossierRepository implements DossierRepository {
  readonly saved: DossierToStore[] = [];
  readonly loaded: { lineVariantId: string; operatingDay: string; stopId: bigint }[] = [];
  readonly dossiers = new Map<string, StoredDossier>();
  readonly protocols: (ComplaintProtocol & { dossierId: string })[] = [];

  /**
   * Starts with one wait report and the collection given, which may be none.
   */
  constructor(
    private readonly report: StoredWaitReport | null = waitReport(),
    private readonly job: CollectionForWait | null = collection(),
  ) {}

  /**
   * Returns the one wait report it holds when the id matches.
   */
  async findWaitReport(waitReportId: string): Promise<StoredWaitReport | null> {
    return waitReportId === WAIT_REPORT_ID ? this.report : null;
  }

  /**
   * Returns the dossier saved for the wait, if any.
   */
  async findDossier(waitReportId: string): Promise<StoredDossier | null> {
    return this.dossiers.get(waitReportId) ?? null;
  }

  /**
   * Records what was asked and returns the collection it holds.
   */
  async loadCollection(
    lineVariantId: string,
    operatingDay: OperatingDay,
    stopId: bigint,
  ): Promise<CollectionForWait | null> {
    this.loaded.push({ lineVariantId, operatingDay: operatingDay.toString(), stopId });
    return this.job;
  }

  /**
   * Keeps one dossier per wait, like the unique key in the database, returning the first one with created false on a repeat.
   */
  async save(dossier: DossierToStore): Promise<GeneratedDossier> {
    this.saved.push(dossier);
    const existing = this.dossiers.get(dossier.waitReportId);
    if (existing) {
      return { ...existing, created: false };
    }
    const stored: StoredDossier = {
      id: `dossier-${this.dossiers.size + 1}`,
      waitReportId: dossier.waitReportId,
      createdAt: new Date('2026-12-16T12:00:00Z'),
      snapshot: dossier.snapshot,
    };
    this.dossiers.set(dossier.waitReportId, stored);
    return { ...stored, created: true };
  }

  /**
   * Keeps one protocol per channel and number, like the unique key in the database, refusing a number of another dossier.
   */
  async saveProtocol(
    dossierId: string,
    protocol: NewComplaintProtocol,
  ): Promise<ComplaintProtocol> {
    const existing = this.protocols.find(
      (kept) =>
        kept.channel === protocol.channel && kept.protocolNumber === protocol.protocolNumber,
    );
    if (existing && existing.dossierId !== dossierId) {
      throw new ProtocolTakenError();
    }
    if (existing) {
      const { id, registeredAt } = existing;
      return { ...protocol, id, registeredAt, created: false };
    }
    const stored = { id: `protocol-${this.protocols.length + 1}`, ...protocol, created: true };
    this.protocols.push({ ...stored, dossierId });
    return stored;
  }
}
