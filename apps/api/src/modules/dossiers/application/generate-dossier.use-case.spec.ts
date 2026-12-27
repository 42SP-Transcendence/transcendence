import { CollectionNotAvailableError } from '../domain/collection-not-available.error';
import { WaitReportNotFoundError } from '../domain/wait-report-not-found.error';
import {
  collection,
  FakeDossierRepository,
  OWNER_ID,
  WAIT_REPORT_ID,
  waitReport,
} from '../test/fake-dossier.repository';
import { GenerateDossier } from './generate-dossier.use-case';

describe('GenerateDossier', () => {
  it('builds the dossier from the collection of the wait day and freezes it', async () => {
    const repository = new FakeDossierRepository();

    const result = await new GenerateDossier(repository).execute(OWNER_ID, WAIT_REPORT_ID);

    expect(repository.loaded).toEqual([
      { lineVariantId: 'variant-1', operatingDay: '2026-12-15', stopId: 2n },
    ]);
    expect(repository.saved[0]).toMatchObject({
      waitReportId: WAIT_REPORT_ID,
      collectionJobId: 'job-1',
      methodVersion: 'dossie-v1',
      gtfsFeedId: 7,
    });
    expect(result).toMatchObject({
      id: 'dossier-1',
      created: true,
      snapshot: {
        method: 'dossie-v1',
        assessmentMethod: 'faixa-v1+partida-v1',
        wait: {
          stopId: '2',
          startedAt: '2026-12-15T21:00:00.000Z',
          endedAt: '2026-12-15T21:40:00.000Z',
          outcome: 'gave_up',
        },
        stopName: 'Av. Francisco Matarazzo, 1000',
        band: { verdict: 'below', scheduledHeadwaySecs: 600 },
        indication: 'band_below',
        complaintSuggested: true,
      },
    });
    expect(result.snapshot.assessment).toMatchObject({
      waitSecs: 2400,
      coverageRatio: 1,
      firstObservationAt: '2026-12-15T21:00:00.000Z',
      scheduledHeadwaySecs: 600,
    });
    expect(result.snapshot.assessment.estimatedPasses).toHaveLength(1);
    expect(result.snapshot.assessment.initialObservation).toMatchObject({
      observedAt: '2026-12-15T21:00:00.000Z',
      nearestVehicle: { vehiclePrefix: '11001' },
    });
    expect(result.snapshot.sp156).not.toBeNull();
  });

  it('returns the frozen dossier on a later call without reading the collection again', async () => {
    const repository = new FakeDossierRepository();
    const generate = new GenerateDossier(repository);
    const first = await generate.execute(OWNER_ID, WAIT_REPORT_ID);

    const second = await generate.execute(OWNER_ID, WAIT_REPORT_ID);

    expect(second).toEqual({ ...first, created: false });
    expect(repository.loaded).toHaveLength(1);
    expect(repository.saved).toHaveLength(1);
  });

  it.each([
    ['an unknown wait', 'ana', '0193a6f2-7c1e-7d4b-9a3e-000000000000'],
    ["another user's wait", 'bia', WAIT_REPORT_ID],
  ])('refuses %s', async (_label, userId, waitReportId) => {
    const repository = new FakeDossierRepository();

    await expect(new GenerateDossier(repository).execute(userId, waitReportId)).rejects.toThrow(
      WaitReportNotFoundError,
    );
    expect(repository.loaded).toEqual([]);
  });

  it.each([
    ['there was no collection', null, 'collection_not_found'],
    ['the collection has no feed', collection({ gtfsFeedId: null }), 'collection_not_found'],
    ['the collection is running', collection({ status: 'running' }), 'collection_not_finished'],
    ['the collection is pending', collection({ status: 'pending' }), 'collection_not_finished'],
    ['the bands are not assessed yet', collection({ bandAssessments: [] }), 'assessment_pending'],
    [
      'the bands are assessed only by another method',
      collection({
        bandAssessments: collection().bandAssessments.map((band) => ({
          ...band,
          methodVersion: 'faixa-v0',
        })),
      }),
      'assessment_pending',
    ],
  ] as const)('refuses when %s', async (_label, job, reason) => {
    const repository = new FakeDossierRepository(waitReport(), job);

    const error = await new GenerateDossier(repository)
      .execute(OWNER_ID, WAIT_REPORT_ID)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(CollectionNotAvailableError);
    expect(error).toMatchObject({ reason });
    expect(repository.saved).toEqual([]);
  });

  it('refuses a stop the line does not serve, since no pass could be estimated there', async () => {
    const repository = new FakeDossierRepository(waitReport({ stopId: 99n }));

    await expect(
      new GenerateDossier(repository).execute(OWNER_ID, WAIT_REPORT_ID),
    ).rejects.toMatchObject({ reason: 'stop_not_on_line' });
    expect(repository.saved).toEqual([]);
  });

  it('builds the dossier of a collection without frozen bands, which the collector never grades', async () => {
    const repository = new FakeDossierRepository(
      waitReport(),
      collection({ bands: [], bandAssessments: [] }),
    );

    const result = await new GenerateDossier(repository).execute(OWNER_ID, WAIT_REPORT_ID);

    expect(result.snapshot).toMatchObject({
      band: null,
      indication: 'band_not_assessed',
      sp156: null,
      assessment: { scheduledHeadwaySecs: null },
    });
  });

  it('builds the dossier of a collection that failed midway, with its gaps as ours', async () => {
    const job = collection({ status: 'failed', bandAssessments: [] });
    const repository = new FakeDossierRepository(waitReport(), {
      ...job,
      attempts: job.attempts.map((attempt, index) =>
        index >= 30 ? { ...attempt, outcome: 'collector_failed' as const, readings: [] } : attempt,
      ),
    });

    const result = await new GenerateDossier(repository).execute(OWNER_ID, WAIT_REPORT_ID);

    expect(result.snapshot.assessment.gaps).toEqual([
      { start: '2026-12-15T21:25:00.000Z', end: '2026-12-15T21:40:00.000Z', cause: 'ours' },
    ]);
  });

  it('ignores band assessments of another method, feed or band and names the stop by its id when unknown', async () => {
    const job = collection();
    const repository = new FakeDossierRepository(waitReport(), {
      ...job,
      stopName: null,
      bandAssessments: job.bandAssessments.flatMap((band) => [
        { ...band, methodVersion: 'faixa-v0' },
        { ...band, gtfsFeedId: 6 },
        { ...band, bandStartSecs: 68_400, bandEndSecs: 71_999 },
      ]),
    });

    const result = await new GenerateDossier(repository).execute(OWNER_ID, WAIT_REPORT_ID);

    expect(result.snapshot).toMatchObject({
      band: null,
      stopName: 'Ponto 2',
      indication: 'long_wait',
    });
  });
});
