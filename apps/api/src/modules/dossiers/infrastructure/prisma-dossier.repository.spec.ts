import { OperatingDay } from '@transcendence/core';
import type { PrismaClient } from '@transcendence/database';

import type { DossierSnapshot } from '../application/ports';
import { ProtocolTakenError } from '../domain/protocol-taken.error';
import { PrismaDossierRepository } from './prisma-dossier.repository';

const snapshot = { method: 'dossie-v1' } as DossierSnapshot;
const row = {
  id: 'dossier-1',
  waitReportId: 'wait-1',
  createdAt: new Date('2026-12-16T12:00:00Z'),
  evidenceSnapshot: snapshot,
};
const job = {
  id: 'job-1',
  status: 'done',
  intervalSecs: 30,
  gtfsFeedId: 7,
  lineVariant: {
    lt: '8000',
    tl: 10,
    directionId: 1,
    terminalMain: 'Pça. Ramos De Azevedo',
    terminalSecondary: 'Term. Lapa',
  },
  scheduledBands: [],
  scheduledStops: [],
  attempts: [
    {
      requestedAt: new Date('2026-12-15T21:00:00Z'),
      outcome: 'ok',
      positions: [
        { vehiclePrefix: '11001', observedAt: new Date('2026-12-15T21:00:00Z'), lat: 1, lon: 2 },
      ],
    },
  ],
  bandAssessments: [],
};

/**
 * Builds a repository over a Prisma double that records the collection lookup and every dossier write, refusing the write as a duplicate when told.
 */
function setup({ found = true, stop = true, duplicate = false } = {}) {
  const lookups: unknown[] = [];
  const writes: unknown[] = [];
  const prisma = {
    collectionJob: {
      findUnique: (args: unknown) => {
        lookups.push(args);
        return Promise.resolve(found ? job : null);
      },
    },
    stop: {
      findUnique: () => Promise.resolve(stop ? { name: 'Av. Francisco Matarazzo, 1000' } : null),
    },
    dossier: {
      create: (args: unknown) => {
        writes.push(args);
        return duplicate
          ? Promise.reject(Object.assign(new Error('unique'), { code: 'P2002' }))
          : Promise.resolve(row);
      },
      findUnique: () => Promise.resolve(duplicate ? row : null),
    },
  };
  return {
    repository: new PrismaDossierRepository(prisma as unknown as PrismaClient),
    lookups,
    writes,
  };
}

const toStore = {
  waitReportId: 'wait-1',
  collectionJobId: 'job-1',
  methodVersion: 'dossie-v1',
  gtfsFeedId: 7,
  snapshot,
};

describe('PrismaDossierRepository', () => {
  it('reads the collection of the variant on the day, naming the line by its sign and the direction by its terminal', async () => {
    const { repository, lookups } = setup();

    const collection = await repository.loadCollection(
      'variant-1',
      OperatingDay.parse('2026-12-15'),
      2n,
    );

    expect(lookups[0]).toMatchObject({
      where: {
        lineVariantId_operatingDay: {
          lineVariantId: 'variant-1',
          operatingDay: new Date('2026-12-15T00:00:00Z'),
        },
      },
    });
    expect(collection).toMatchObject({
      jobId: 'job-1',
      status: 'done',
      gtfsFeedId: 7,
      line: {
        code: '8000-10',
        name: 'Pça. Ramos De Azevedo – Term. Lapa',
        headsign: 'Term. Lapa',
      },
      stopName: 'Av. Francisco Matarazzo, 1000',
      attempts: [{ outcome: 'ok', readings: [{ vehiclePrefix: '11001', lat: 1, lon: 2 }] }],
    });
  });

  it('returns null without a collection and no stop name for an unknown stop', async () => {
    await expect(
      setup({ found: false }).repository.loadCollection(
        'variant-1',
        OperatingDay.parse('2026-12-15'),
        2n,
      ),
    ).resolves.toBeNull();
    await expect(
      setup({ stop: false }).repository.loadCollection(
        'variant-1',
        OperatingDay.parse('2026-12-15'),
        2n,
      ),
    ).resolves.toMatchObject({ stopName: null });
  });

  it('stores the dossier with its snapshot as the frozen evidence', async () => {
    const { repository, writes } = setup();

    await expect(repository.save(toStore)).resolves.toEqual({
      id: 'dossier-1',
      waitReportId: 'wait-1',
      createdAt: new Date('2026-12-16T12:00:00Z'),
      snapshot,
      created: true,
    });
    expect(writes[0]).toMatchObject({
      data: {
        waitReportId: 'wait-1',
        collectionJobId: 'job-1',
        methodVersion: 'dossie-v1',
        gtfsFeedId: 7,
        evidenceSnapshot: snapshot,
      },
    });
  });

  it('returns the dossier stored first when another request won the race', async () => {
    await expect(setup({ duplicate: true }).repository.save(toStore)).resolves.toMatchObject({
      id: 'dossier-1',
      created: false,
    });
  });
});

const protocol = {
  channel: 'sp156' as const,
  protocolNumber: '2026-0012345',
  registeredAt: '2026-12-16',
};

/**
 * Builds a repository over a Prisma double that accepts the protocol, or fails with the error code given and finds the protocol kept before, if any.
 */
function protocolSetup(code?: string, kept: { dossierId: string } | null = null) {
  const calls: unknown[] = [];
  const prisma = {
    complaintProtocol: {
      create: (args: unknown) => {
        calls.push(args);
        return code
          ? Promise.reject(Object.assign(new Error('refused'), { code }))
          : Promise.resolve({ id: 'protocol-1' });
      },
      findUnique: (args: unknown) => {
        calls.push(args);
        return Promise.resolve(
          kept && { id: 'protocol-0', registeredAt: new Date('2026-12-15T00:00:00Z'), ...kept },
        );
      },
    },
  };
  return {
    repository: new PrismaDossierRepository(prisma as unknown as PrismaClient),
    calls,
  };
}

describe('PrismaDossierRepository protocols', () => {
  it('stores the protocol with its calendar date', async () => {
    const { repository, calls } = protocolSetup();

    await expect(repository.saveProtocol('dossier-1', protocol)).resolves.toEqual({
      id: 'protocol-1',
      ...protocol,
      created: true,
    });
    expect(calls).toMatchObject([
      {
        data: {
          dossierId: 'dossier-1',
          channel: 'sp156',
          protocolNumber: '2026-0012345',
          registeredAt: new Date('2026-12-16T00:00:00Z'),
        },
      },
    ]);
  });

  it('returns the protocol kept before for the same dossier, with its own date', async () => {
    const { repository, calls } = protocolSetup('P2002', { dossierId: 'dossier-1' });

    await expect(repository.saveProtocol('dossier-1', protocol)).resolves.toEqual({
      id: 'protocol-0',
      ...protocol,
      registeredAt: '2026-12-15',
      created: false,
    });
    expect(calls[1]).toMatchObject({
      where: {
        channel_protocolNumber: { channel: 'sp156', protocolNumber: '2026-0012345' },
      },
    });
  });

  it('refuses a number kept for another dossier', async () => {
    const { repository } = protocolSetup('P2002', { dossierId: 'dossier-2' });

    await expect(repository.saveProtocol('dossier-1', protocol)).rejects.toBeInstanceOf(
      ProtocolTakenError,
    );
  });

  it('passes on any other database error', async () => {
    await expect(
      protocolSetup('P2003').repository.saveProtocol('dossier-1', protocol),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
});
