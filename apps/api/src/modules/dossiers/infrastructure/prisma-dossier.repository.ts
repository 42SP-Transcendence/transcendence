import type { OperatingDay } from '@transcendence/core';
import type { Prisma, PrismaClient } from '@transcendence/database';
import type { ComplaintProtocol, NewComplaintProtocol } from '@transcendence/schemas';

import type {
  CollectionForWait,
  DossierRepository,
  DossierSnapshot,
  DossierToStore,
  GeneratedDossier,
  StoredDossier,
  StoredWaitReport,
} from '../application/ports';
import { ProtocolTakenError } from '../domain/protocol-taken.error';

/**
 * Tells whether Prisma refused a write for breaking a unique key.
 */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

/**
 * Reads a stored dossier row as the frozen dossier it holds.
 */
function storedOf(row: {
  id: string;
  waitReportId: string;
  createdAt: Date;
  evidenceSnapshot: Prisma.JsonValue;
}): StoredDossier {
  return {
    id: row.id,
    waitReportId: row.waitReportId,
    createdAt: row.createdAt,
    snapshot: row.evidenceSnapshot as unknown as DossierSnapshot,
  };
}

const DOSSIER_FIELDS = { id: true, waitReportId: true, createdAt: true, evidenceSnapshot: true };

export class PrismaDossierRepository implements DossierRepository {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Reads who reported a wait, on which line and stop, when and how it ended.
   */
  async findWaitReport(waitReportId: string): Promise<StoredWaitReport | null> {
    return this.prisma.waitReport.findUnique({
      where: { id: waitReportId },
      select: {
        userId: true,
        lineVariantId: true,
        stopId: true,
        startedAt: true,
        endedAt: true,
        outcome: true,
      },
    });
  }

  /**
   * Reads the dossier already frozen for a wait, if any.
   */
  async findDossier(waitReportId: string): Promise<StoredDossier | null> {
    const row = await this.prisma.dossier.findUnique({
      where: { waitReportId },
      select: DOSSIER_FIELDS,
    });
    return row ? storedOf(row) : null;
  }

  /**
   * Reads the collection of a line variant on an operating day with its frozen bands and stops, its polls with their positions and its band assessments, plus the line names and the stop name; returns null when there was no collection.
   */
  async loadCollection(
    lineVariantId: string,
    operatingDay: OperatingDay,
    stopId: bigint,
  ): Promise<CollectionForWait | null> {
    const job = await this.prisma.collectionJob.findUnique({
      where: {
        lineVariantId_operatingDay: {
          lineVariantId,
          operatingDay: new Date(`${operatingDay.toString()}T00:00:00Z`),
        },
      },
      select: {
        id: true,
        status: true,
        intervalSecs: true,
        gtfsFeedId: true,
        lineVariant: {
          select: {
            lt: true,
            tl: true,
            directionId: true,
            terminalMain: true,
            terminalSecondary: true,
          },
        },
        scheduledBands: {
          select: {
            bandStartSecs: true,
            bandEndSecs: true,
            scheduledHeadwaySecs: true,
            expectedCount: true,
          },
          orderBy: { bandStartSecs: 'asc' },
        },
        scheduledStops: {
          select: {
            stopSequence: true,
            stopId: true,
            arrivalOffsetSecs: true,
            lat: true,
            lon: true,
          },
          orderBy: { stopSequence: 'asc' },
        },
        attempts: {
          select: {
            requestedAt: true,
            outcome: true,
            positions: { select: { vehiclePrefix: true, observedAt: true, lat: true, lon: true } },
          },
          orderBy: { requestedAt: 'asc' },
        },
        bandAssessments: {
          select: {
            bandStartSecs: true,
            bandEndSecs: true,
            scheduledHeadwaySecs: true,
            verdict: true,
            methodVersion: true,
            gtfsFeedId: true,
          },
        },
      },
    });
    if (!job) {
      return null;
    }
    const stop = await this.prisma.stop.findUnique({ where: { stopId }, select: { name: true } });
    const { lt, tl, directionId, terminalMain, terminalSecondary } = job.lineVariant;
    return {
      jobId: job.id,
      status: job.status,
      intervalSecs: job.intervalSecs,
      gtfsFeedId: job.gtfsFeedId,
      line: {
        code: `${lt}-${tl}`,
        name: `${terminalMain} – ${terminalSecondary}`,
        headsign: directionId === 0 ? terminalMain : terminalSecondary,
      },
      stopName: stop?.name ?? null,
      stops: job.scheduledStops,
      bands: job.scheduledBands,
      attempts: job.attempts.map(({ positions, ...attempt }) => ({
        ...attempt,
        readings: positions,
      })),
      bandAssessments: job.bandAssessments,
    };
  }

  /**
   * Stores the dossier of a wait with its frozen evidence; when another request stored one first, returns that one with created false.
   */
  async save(dossier: DossierToStore): Promise<GeneratedDossier> {
    try {
      const row = await this.prisma.dossier.create({
        data: {
          waitReportId: dossier.waitReportId,
          collectionJobId: dossier.collectionJobId,
          methodVersion: dossier.methodVersion,
          gtfsFeedId: dossier.gtfsFeedId,
          evidenceSnapshot: dossier.snapshot as unknown as Prisma.InputJsonValue,
        },
        select: DOSSIER_FIELDS,
      });
      return { ...storedOf(row), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const existing = await this.findDossier(dossier.waitReportId);
      if (!existing) {
        throw error;
      }
      return { ...existing, created: false };
    }
  }

  /**
   * Stores a protocol of a dossier; when the channel already has the number, returns it with created false if it is of the same dossier and refuses it otherwise.
   */
  async saveProtocol(
    dossierId: string,
    protocol: NewComplaintProtocol,
  ): Promise<ComplaintProtocol> {
    const { channel, protocolNumber, registeredAt } = protocol;
    try {
      const { id } = await this.prisma.complaintProtocol.create({
        data: {
          dossierId,
          channel,
          protocolNumber,
          registeredAt: new Date(`${registeredAt}T00:00:00Z`),
        },
        select: { id: true },
      });
      return { id, ...protocol, created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const existing = await this.prisma.complaintProtocol.findUnique({
        where: { channel_protocolNumber: { channel, protocolNumber } },
        select: { id: true, dossierId: true, registeredAt: true },
      });
      if (!existing) {
        throw error;
      }
      if (existing.dossierId !== dossierId) {
        throw new ProtocolTakenError();
      }
      return {
        id: existing.id,
        channel,
        protocolNumber,
        registeredAt: existing.registeredAt.toISOString().slice(0, 10),
        created: false,
      };
    }
  }
}
