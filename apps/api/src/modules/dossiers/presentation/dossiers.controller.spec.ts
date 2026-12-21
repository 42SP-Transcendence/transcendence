import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AuthenticateSession } from '../../auth/application/authenticate-session.use-case';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { authWorld, PASSWORD } from '../../auth/test/auth-world';
import { GenerateDossier } from '../application/generate-dossier.use-case';
import type { CollectionForWait } from '../application/ports';
import {
  collection,
  FakeDossierRepository,
  WAIT_REPORT_ID,
  waitReport,
} from '../test/fake-dossier.repository';
import { DossiersController } from './dossiers.controller';

describe('POST /wait-reports/:id/dossier', () => {
  let app: INestApplication;
  let cookie: string;

  /**
   * Starts the app with a session for ana and a store holding her wait and the collection given.
   */
  async function start(job: CollectionForWait | null = collection(), owner?: string) {
    const world = authWorld();
    const userId = await world.register('ana@exemplo.com');
    const session = await world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD });
    cookie = `session=${session.token}`;
    const repository = new FakeDossierRepository(waitReport({ userId: owner ?? userId }), job);
    const module = await Test.createTestingModule({
      controllers: [DossiersController],
      providers: [
        SessionGuard,
        { provide: AuthenticateSession, useValue: world.authenticate },
        { provide: GenerateDossier, useValue: new GenerateDossier(repository) },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
    return repository;
  }

  afterEach(async () => {
    await app.close();
  });

  /**
   * Posts to the dossier route of a wait, with the session cookie unless told otherwise, and returns the status and the answer.
   */
  async function post(id = WAIT_REPORT_ID, session = cookie) {
    const response = await fetch(`${await app.getUrl()}/wait-reports/${id}/dossier`, {
      method: 'POST',
      headers: { cookie: session },
    });
    return { status: response.status, answer: (await response.json()) as Record<string, unknown> };
  }

  it('answers 401 without a session', async () => {
    const repository = await start();

    await expect(post(WAIT_REPORT_ID, '')).resolves.toMatchObject({
      status: 401,
      answer: { message: 'unauthenticated' },
    });
    expect(repository.loaded).toEqual([]);
  });

  it('answers the dossier with its texts and frozen evidence, then the same one with created false', async () => {
    await start();

    const first = await post();

    expect(first.status).toBe(200);
    expect(first.answer).toMatchObject({
      id: 'dossier-1',
      waitReportId: WAIT_REPORT_ID,
      createdAt: '2026-12-16T12:00:00.000Z',
      created: true,
      method: 'dossie-v1',
      indication: 'band_below',
      complaintSuggested: true,
      line: { code: '8000-10' },
    });
    expect(first.answer.lai).toEqual(expect.stringContaining('Lei Federal 12.527/2011'));
    expect(first.answer.callScript).toHaveLength(6);
    await expect(post()).resolves.toEqual({
      status: 200,
      answer: { ...first.answer, created: false },
    });
  });

  it.each([
    ['an id that is not a UUID', 'abc', undefined],
    ['an unknown wait', '0193a6f2-7c1e-7d4b-9a3e-000000000000', undefined],
    ["another user's wait", WAIT_REPORT_ID, 'bia'],
  ])('answers 404 for %s', async (_label, id, owner) => {
    await start(collection(), owner);

    await expect(post(id)).resolves.toMatchObject({
      status: 404,
      answer: { message: 'wait_report_not_found' },
    });
  });

  it.each([
    ['collection_not_found', null],
    ['collection_not_finished', collection({ status: 'running' })],
    ['assessment_pending', collection({ bandAssessments: [] })],
    ['stop_not_on_line', collection({ stops: collection().stops.slice(0, 1) })],
  ])('answers 409 %s', async (message, job) => {
    await start(job);

    await expect(post()).resolves.toMatchObject({ status: 409, answer: { message } });
  });
});
