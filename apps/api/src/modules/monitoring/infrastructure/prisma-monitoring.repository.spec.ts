import { OperatingDay } from '@transcendence/core';
import type { PrismaClient } from '@transcendence/database';

import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { VARIANT_ID } from '../test/fake-monitoring.repository';
import { PrismaMonitoringRepository } from './prisma-monitoring.repository';

const monitoring = {
  userId: 'ana',
  lineVariantId: VARIANT_ID,
  operatingDay: OperatingDay.parse('2026-12-01'),
  intervalSecs: 30,
  firstPollAt: new Date('2026-12-01T15:00:00Z'),
};
const key = { lineVariantId: VARIANT_ID, operatingDay: new Date('2026-12-01T00:00:00Z') };

/**
 * Builds a repository over a Prisma double that only works inside a transaction and records every write.
 */
function setup({ variant = true, inserted = 1 } = {}) {
  const writes: { table: string; args: unknown }[] = [];
  const write = (table: string) => (args: unknown) => {
    writes.push({ table, args });
    return Promise.resolve({ count: inserted });
  };
  const tx = {
    lineVariant: { findUnique: () => Promise.resolve(variant ? { id: VARIANT_ID } : null) },
    collectionJob: {
      createMany: write('collectionJob'),
      findUniqueOrThrow: () => Promise.resolve({ id: 'job-1' }),
    },
    monitoringRequest: {
      createMany: write('monitoringRequest'),
      findUniqueOrThrow: () => Promise.resolve({ id: 'request-1', collectionJobId: 'job-1' }),
    },
  };
  const prisma = { $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) };
  return { repository: new PrismaMonitoringRepository(prisma as unknown as PrismaClient), writes };
}

describe('PrismaMonitoringRepository', () => {
  it('stores the collection and the request in one transaction, skipping duplicates', async () => {
    const { repository, writes } = setup();

    await expect(repository.request(monitoring)).resolves.toEqual({
      id: 'request-1',
      collectionJobId: 'job-1',
      created: true,
    });
    expect(writes).toEqual([
      {
        table: 'collectionJob',
        args: {
          data: [{ ...key, intervalSecs: 30, nextPollAt: monitoring.firstPollAt }],
          skipDuplicates: true,
        },
      },
      {
        table: 'monitoringRequest',
        args: {
          data: [{ ...key, userId: 'ana', collectionJobId: 'job-1' }],
          skipDuplicates: true,
        },
      },
    ]);
  });

  it('returns the existing request when the insert was skipped', async () => {
    const { repository } = setup({ inserted: 0 });

    await expect(repository.request(monitoring)).resolves.toEqual({
      id: 'request-1',
      collectionJobId: 'job-1',
      created: false,
    });
  });

  it('refuses an unknown line variant before writing anything', async () => {
    const { repository, writes } = setup({ variant: false });

    await expect(repository.request(monitoring)).rejects.toBeInstanceOf(LineVariantNotFoundError);
    expect(writes).toEqual([]);
  });
});
