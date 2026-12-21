import type { PrismaClient } from '@transcendence/database';

import { PrismaLineRepository } from './prisma-line.repository';

/**
 * Builds a repository over a Prisma double that records the SQL and its values and answers the given rows.
 */
function setup(rows: unknown[] = []) {
  const calls: { sql: string; values: unknown[] }[] = [];
  const prisma = {
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ sql: strings.join('?'), values });
      return Promise.resolve(rows);
    },
  };
  return { repository: new PrismaLineRepository(prisma as unknown as PrismaClient), calls };
}

describe('PrismaLineRepository', () => {
  it('matches the code by its start and the names anywhere, with the limit as a value', async () => {
    const { repository, calls } = setup();

    await repository.search('8000', 40);

    expect(calls[0]?.values).toEqual(['8000%', '%8000%', '%8000%', '%8000%', 40]);
    expect(calls[0]?.sql).toContain('ORDER BY lv.route_id, lv.direction_id');
  });

  it('escapes the LIKE wildcards typed in the query', async () => {
    const { repository, calls } = setup();

    await repository.search('50%_a\\', 40);

    expect(calls[0]?.values[0]).toBe('50\\%\\_a\\\\%');
  });

  it('maps the rows to variants', async () => {
    const { repository } = setup([
      {
        id: 'v1',
        route_id: '8000-10',
        direction_id: 1,
        long_name: 'Term. Lapa - Pça. Ramos De Azevedo',
        headsign: 'Term. Lapa',
      },
    ]);

    await expect(repository.search('8000', 40)).resolves.toEqual([
      {
        id: 'v1',
        routeId: '8000-10',
        directionId: 1,
        longName: 'Term. Lapa - Pça. Ramos De Azevedo',
        headsign: 'Term. Lapa',
      },
    ]);
  });
});
