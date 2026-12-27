import type { PrismaClient } from '@transcendence/database';

import { PrismaProtocolRepository } from './prisma-protocol.repository';

const row = {
  id: 'protocol-1',
  channel: 'sp156',
  protocolNumber: '2026-0012345',
  registeredAt: new Date('2026-12-16T00:00:00Z'),
  answeredAt: null,
  dossier: { waitReportId: 'wait-1', waitReport: { user: { email: 'ana@exemplo.com' } } },
};
const stored = {
  id: 'protocol-1',
  waitReportId: 'wait-1',
  channel: 'sp156',
  protocolNumber: '2026-0012345',
  registeredAt: '2026-12-16',
  answeredAt: null,
};

/**
 * Builds a repository over a Prisma double that records every call, finds the row given and changes the number of rows given.
 */
function setup({ found = row as typeof row | null, count = 1 } = {}) {
  const calls: unknown[] = [];
  /**
   * Returns a Prisma operation that records its arguments and gives the answer.
   */
  const answering = (answer: unknown) => (args: unknown) => {
    calls.push(args);
    return Promise.resolve(answer);
  };
  const prisma = {
    complaintProtocol: {
      findMany: answering(found ? [found] : []),
      findFirst: answering(found),
      update: answering({ id: 'protocol-1' }),
      updateMany: answering({ count }),
    },
  };
  return { repository: new PrismaProtocolRepository(prisma as unknown as PrismaClient), calls };
}

describe('PrismaProtocolRepository', () => {
  it('lists the protocols of the user with calendar dates', async () => {
    const { repository, calls } = setup();

    await expect(repository.listOf('ana')).resolves.toEqual([stored]);
    expect(calls).toMatchObject([{ where: { dossier: { waitReport: { userId: 'ana' } } } }]);
  });

  it('finds a protocol only through its owner', async () => {
    const { repository, calls } = setup();

    await expect(repository.findOf('ana', 'protocol-1')).resolves.toEqual(stored);
    expect(calls).toMatchObject([
      { where: { id: 'protocol-1', dossier: { waitReport: { userId: 'ana' } } } },
    ]);
    await expect(setup({ found: null }).repository.findOf('bia', 'protocol-1')).resolves.toBeNull();
  });

  it('stores the answer as a calendar date', async () => {
    const { repository, calls } = setup();

    await repository.saveAnswer('protocol-1', '2026-12-20');

    expect(calls).toMatchObject([
      { where: { id: 'protocol-1' }, data: { answeredAt: new Date('2026-12-20T00:00:00Z') } },
    ]);
  });

  it('reads the due reminders of active accounts', async () => {
    const { repository, calls } = setup();

    await expect(repository.listDueReminders('2026-12-17')).resolves.toEqual([
      {
        id: 'protocol-1',
        email: 'ana@exemplo.com',
        protocolNumber: '2026-0012345',
        registeredAt: '2026-12-16',
      },
    ]);
    expect(calls).toMatchObject([
      {
        where: {
          channel: 'sp156',
          registeredAt: { lte: new Date('2026-12-17T00:00:00Z') },
          answeredAt: null,
          reminderSentAt: null,
          dossier: { waitReport: { user: { suspendedAt: null, deletedAt: null } } },
        },
      },
    ]);
  });

  it('claims a reminder only while it is unsent and unanswered', async () => {
    const at = new Date('2026-12-26T12:00:00Z');
    const { repository, calls } = setup();

    await expect(repository.claimReminder('protocol-1', at)).resolves.toBe(true);
    expect(calls).toEqual([
      {
        where: { id: 'protocol-1', reminderSentAt: null, answeredAt: null },
        data: { reminderSentAt: at },
      },
    ]);
    await expect(setup({ count: 0 }).repository.claimReminder('protocol-1', at)).resolves.toBe(
      false,
    );
  });

  it('releases a reminder that was not sent', async () => {
    const { repository, calls } = setup();

    await repository.releaseReminder('protocol-1');

    expect(calls).toEqual([{ where: { id: 'protocol-1' }, data: { reminderSentAt: null } }]);
  });
});
