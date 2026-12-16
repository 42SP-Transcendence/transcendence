import type { PrismaClient } from '@transcendence/database';

import { PrismaBandAssessments } from './prisma-band-assessments';

const band = {
  bandStartSecs: 21600,
  bandEndSecs: 25200,
  scheduledHeadwaySecs: 600,
  expectedCount: 6,
};

/**
 * Builds a repository over a Prisma double that answers the job lookup with the given row and records every call.
 */
function withPrisma(job: unknown = null) {
  const calls: { method: string; args: unknown }[] = [];
  const prisma = {
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ method: '$queryRaw', args: { sql: strings.join('?'), values } });
      return Promise.resolve([{ jobId: 'job-1' }, { jobId: 'job-2' }]);
    },
    collectionJob: {
      findUnique: (args: unknown) => {
        calls.push({ method: 'findUnique', args });
        return Promise.resolve(job);
      },
    },
    bandAssessment: {
      createMany: (args: unknown) => {
        calls.push({ method: 'createMany', args });
        return Promise.resolve({ count: 1 });
      },
    },
  };
  return { repository: new PrismaBandAssessments(prisma as unknown as PrismaClient), calls };
}

/**
 * Builds the job row Prisma returns for a finished collection.
 */
function jobRow(overrides: Record<string, unknown> = {}) {
  return {
    operatingDay: new Date('2026-12-15T00:00:00Z'),
    intervalSecs: 30,
    gtfsFeedId: 3,
    scheduledBands: [band],
    scheduledStops: [{ lat: -23.5, lon: -46.6 }],
    attempts: [{ requestedAt: new Date('2026-12-15T09:00:00Z'), outcome: 'ok' }],
    positions: [
      {
        vehiclePrefix: '11001',
        observedAt: new Date('2026-12-15T09:00:10Z'),
        lat: -23.5,
        lon: -46.6,
      },
    ],
    ...overrides,
  };
}

describe('PrismaBandAssessments', () => {
  it('lists finished collections not yet assessed by the method, passing the method and limit', async () => {
    const { repository, calls } = withPrisma();

    await expect(repository.findUnassessed('faixa-v1+partida-v1', 5)).resolves.toEqual([
      'job-1',
      'job-2',
    ]);

    const [call] = calls;
    expect(call?.args).toMatchObject({ values: ['faixa-v1+partida-v1', 5] });
    expect((call?.args as { sql: string }).sql).toContain("job.status = 'done'");
  });

  it('reads the evidence of a collection with its first stop as the terminal', async () => {
    const { repository, calls } = withPrisma(jobRow());

    const evidence = await repository.loadEvidence('job-1');

    expect(evidence).toMatchObject({
      jobId: 'job-1',
      intervalSecs: 30,
      gtfsFeedId: 3,
      terminal: { lat: -23.5, lon: -46.6 },
      bands: [band],
      attempts: [{ outcome: 'ok' }],
      readings: [{ vehiclePrefix: '11001' }],
    });
    expect(evidence?.operatingDay.toString()).toBe('2026-12-15');
    expect(calls[0]?.args).toMatchObject({
      where: { id: 'job-1' },
      select: { scheduledStops: { orderBy: { stopSequence: 'asc' }, take: 1 } },
    });
  });

  it.each([
    ['the job is gone', null],
    ['the job has no frozen feed', jobRow({ gtfsFeedId: null })],
    ['the job has no frozen stop', jobRow({ scheduledStops: [] })],
  ])('returns null when %s', async (_label, row) => {
    const { repository } = withPrisma(row);

    await expect(repository.loadEvidence('job-1')).resolves.toBeNull();
  });

  it('stores one row per band with the method and feed, skipping duplicates', async () => {
    const { repository, calls } = withPrisma();

    await expect(
      repository.save({
        jobId: 'job-1',
        gtfsFeedId: 3,
        methodVersion: 'faixa-v1+partida-v1',
        assessments: [
          {
            ...band,
            observedCount: null,
            maxObservedGapSecs: null,
            coverageRatio: 0.412,
            verdict: 'not_estimable',
          },
        ],
      }),
    ).resolves.toBe(1);

    expect(calls).toEqual([
      {
        method: 'createMany',
        args: {
          data: [
            {
              jobId: 'job-1',
              ...band,
              maxObservedGapSecs: null,
              observedCount: null,
              coverageRatio: 0.412,
              verdict: 'not_estimable',
              methodVersion: 'faixa-v1+partida-v1',
              gtfsFeedId: 3,
            },
          ],
          skipDuplicates: true,
        },
      },
    ]);
  });
});
