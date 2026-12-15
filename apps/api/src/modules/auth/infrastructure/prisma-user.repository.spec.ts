import type { PrismaClient } from '@transcendence/database';

import { EmailTakenError } from '../domain/auth-errors';
import { PrismaUserRepository } from './prisma-user.repository';

const newUser = { email: 'ana@exemplo.com', displayName: 'Ana', passwordHash: '$argon2id$x' };

/**
 * Builds a repository over a Prisma double whose user.create runs the given function and records its argument.
 */
function repositoryWithCreate(create: (args: { select: object }) => Promise<unknown>): {
  repository: PrismaUserRepository;
  calls: { select: object }[];
} {
  const calls: { select: object }[] = [];
  const prisma = {
    user: {
      create: (args: { select: object }) => {
        calls.push(args);
        return create(args);
      },
    },
  };
  return { repository: new PrismaUserRepository(prisma as unknown as PrismaClient), calls };
}

describe('PrismaUserRepository', () => {
  it('turns a unique violation on the e-mail into EmailTakenError', async () => {
    const { repository } = repositoryWithCreate(() =>
      Promise.reject(Object.assign(new Error('unique'), { code: 'P2002' })),
    );

    await expect(repository.create(newUser)).rejects.toBeInstanceOf(EmailTakenError);
  });

  it('rethrows any other database error', async () => {
    const failure = Object.assign(new Error('down'), { code: 'P1001' });
    const { repository } = repositoryWithCreate(() => Promise.reject(failure));

    await expect(repository.create(newUser)).rejects.toBe(failure);
  });

  it('finds by the 42 id and links it by updating fortytwoId and removing the password', async () => {
    const calls: { method: string; args: unknown }[] = [];
    const record = (method: string) => (args: unknown) => {
      calls.push({ method, args });
      return Promise.resolve({});
    };
    const prisma = { user: { findUnique: record('findUnique'), update: record('update') } };
    const repository = new PrismaUserRepository(prisma as unknown as PrismaClient);

    await repository.findByFortytwoId('4242');
    await repository.linkFortytwo('user-1', '4242');

    expect(calls).toEqual([
      {
        method: 'findUnique',
        args: { where: { fortytwoId: '4242' }, select: expect.any(Object) },
      },
      {
        method: 'update',
        args: {
          where: { id: 'user-1' },
          data: { fortytwoId: '4242', passwordHash: null },
          select: expect.any(Object),
        },
      },
    ]);
  });

  it('selects only the fields the api needs', async () => {
    const { repository, calls } = repositoryWithCreate(() => Promise.resolve({}));

    await repository.create(newUser);

    expect(calls.flatMap((call) => Object.keys(call.select)).sort()).toEqual([
      'deletedAt',
      'displayName',
      'email',
      'id',
      'locale',
      'passwordHash',
      'role',
      'suspendedAt',
    ]);
  });
});
