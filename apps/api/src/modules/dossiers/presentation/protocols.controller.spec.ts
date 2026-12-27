import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { ZodValidationPipe } from '../../../common/zod-validation.pipe';
import { AuthenticateSession } from '../../auth/application/authenticate-session.use-case';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { authWorld, PASSWORD } from '../../auth/test/auth-world';
import { GenerateDossier } from '../application/generate-dossier.use-case';
import { RegisterProtocol } from '../application/register-protocol.use-case';
import { FakeDossierRepository, WAIT_REPORT_ID, waitReport } from '../test/fake-dossier.repository';
import { ProtocolsController } from './protocols.controller';

const body = { channel: 'sp156', protocolNumber: '2026-0012345', registeredAt: '2026-12-16' };

describe('POST /wait-reports/:id/dossier/protocols', () => {
  let app: INestApplication;
  let cookie: string;
  let repository: FakeDossierRepository;

  /**
   * Starts the app on 17/12/2026 with a session for ana and her wait, with its dossier unless told otherwise.
   */
  async function start({ generated = true } = {}) {
    const world = authWorld();
    const userId = await world.register('ana@exemplo.com');
    const session = await world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD });
    cookie = `session=${session.token}`;
    repository = new FakeDossierRepository(waitReport({ userId }));
    if (generated) {
      await new GenerateDossier(repository).execute(userId, WAIT_REPORT_ID);
    }
    const register = new RegisterProtocol(repository, () => new Date('2026-12-17T15:00:00Z'));
    const module = await Test.createTestingModule({
      controllers: [ProtocolsController],
      providers: [
        SessionGuard,
        { provide: AuthenticateSession, useValue: world.authenticate },
        { provide: RegisterProtocol, useValue: register },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.useGlobalPipes(new ZodValidationPipe());
    await app.listen(0, '127.0.0.1');
  }

  afterEach(async () => {
    await app.close();
  });

  /**
   * Posts a protocol to a wait, with the session cookie unless told otherwise, and returns the status and the answer.
   */
  async function post(protocol: unknown = body, id = WAIT_REPORT_ID, session = cookie) {
    const response = await fetch(`${await app.getUrl()}/wait-reports/${id}/dossier/protocols`, {
      method: 'POST',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify(protocol),
    });
    return { status: response.status, answer: (await response.json()) as unknown };
  }

  it('answers 401 without a session', async () => {
    await start();

    await expect(post(body, WAIT_REPORT_ID, '')).resolves.toMatchObject({ status: 401 });
    expect(repository.protocols).toEqual([]);
  });

  it('answers the protocol, then the same one with created false', async () => {
    await start();

    const answer = { id: 'protocol-1', ...body, created: true };
    await expect(post()).resolves.toEqual({ status: 200, answer });
    await expect(post()).resolves.toEqual({ status: 200, answer: { ...answer, created: false } });
  });

  it('answers 400 with each invalid field', async () => {
    await start();

    await expect(post({ ...body, channel: 'telefone', protocolNumber: '' })).resolves.toMatchObject(
      {
        status: 400,
        answer: {
          message: 'validation_failed',
          issues: [
            { field: 'channel', code: 'channel_invalid' },
            { field: 'protocolNumber', code: 'protocol_number_required' },
          ],
        },
      },
    );
  });

  it.each([
    ['registered_in_future', '2026-12-18'],
    ['registered_before_wait', '2026-12-14'],
  ])('answers 400 %s', async (message, registeredAt) => {
    await start();

    await expect(post({ ...body, registeredAt })).resolves.toMatchObject({
      status: 400,
      answer: { message },
    });
  });

  it.each(['abc', '0193a6f2-7c1e-7d4b-9a3e-000000000000'])(
    'answers 404 wait_report_not_found for the wait %s',
    async (id) => {
      await start();

      await expect(post(body, id)).resolves.toMatchObject({
        status: 404,
        answer: { message: 'wait_report_not_found' },
      });
    },
  );

  it('answers 404 dossier_not_found before the dossier is generated', async () => {
    await start({ generated: false });

    await expect(post()).resolves.toMatchObject({
      status: 404,
      answer: { message: 'dossier_not_found' },
    });
  });

  it('answers 409 when the number belongs to another dossier', async () => {
    await start();
    await repository.saveProtocol('dossier-of-bia', { ...body, channel: 'sp156' });

    await expect(post()).resolves.toMatchObject({
      status: 409,
      answer: { message: 'protocol_already_registered' },
    });
  });
});
