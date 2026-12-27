import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { ZodValidationPipe } from '../../../common/zod-validation.pipe';
import { AuthenticateSession } from '../../auth/application/authenticate-session.use-case';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { authWorld, PASSWORD } from '../../auth/test/auth-world';
import { AnswerProtocol } from '../application/answer-protocol.use-case';
import { ListMyProtocols } from '../application/list-my-protocols.use-case';
import { FakeProtocolRepository, protocol, PROTOCOL_ID } from '../test/fake-protocol.repository';
import { MyProtocolsController } from './my-protocols.controller';

const listed = {
  id: PROTOCOL_ID,
  waitReportId: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e61',
  channel: 'sp156',
  protocolNumber: '2026-0012345',
  registeredAt: '2026-12-16',
  answeredAt: null,
  overdue: true,
};

describe('/protocols', () => {
  let app: INestApplication;
  let cookie: string;

  beforeEach(async () => {
    const world = authWorld();
    const userId = await world.register('ana@exemplo.com');
    const session = await world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD });
    cookie = `session=${session.token}`;
    const repository = new FakeProtocolRepository([protocol({ userId })]);
    const now = () => new Date('2026-12-27T15:00:00Z');
    const module = await Test.createTestingModule({
      controllers: [MyProtocolsController],
      providers: [
        SessionGuard,
        { provide: AuthenticateSession, useValue: world.authenticate },
        { provide: ListMyProtocols, useValue: new ListMyProtocols(repository, now) },
        { provide: AnswerProtocol, useValue: new AnswerProtocol(repository, now) },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.useGlobalPipes(new ZodValidationPipe());
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  /**
   * Calls a path, with the session cookie unless told otherwise, and returns the status and the answer.
   */
  async function call(path: string, body?: unknown, session = cookie) {
    const response = await fetch(`${await app.getUrl()}${path}`, {
      method: body ? 'PUT' : 'GET',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, answer: (await response.json()) as unknown };
  }

  it('answers 401 without a session', async () => {
    await expect(call('/protocols', undefined, '')).resolves.toMatchObject({ status: 401 });
    await expect(
      call(`/protocols/${PROTOCOL_ID}/answer`, { answeredAt: '2026-12-20' }, ''),
    ).resolves.toMatchObject({ status: 401 });
  });

  it('lists the overdue protocol, then as answered', async () => {
    const answered = { ...listed, answeredAt: '2026-12-20', overdue: false };

    await expect(call('/protocols')).resolves.toEqual({ status: 200, answer: [listed] });
    await expect(
      call(`/protocols/${PROTOCOL_ID}/answer`, { answeredAt: '2026-12-20' }),
    ).resolves.toEqual({ status: 200, answer: answered });
    await expect(call('/protocols')).resolves.toEqual({ status: 200, answer: [answered] });
  });

  it.each([
    ['answered_in_future', '2026-12-28'],
    ['answered_before_registration', '2026-12-15'],
    ['validation_failed', '20/12/2026'],
  ])('answers 400 %s', async (message, answeredAt) => {
    await expect(call(`/protocols/${PROTOCOL_ID}/answer`, { answeredAt })).resolves.toMatchObject({
      status: 400,
      answer: { message },
    });
  });

  it.each(['abc', '0193a6f2-7c1e-7d4b-9a3e-000000000000'])(
    'answers 404 for the protocol %s',
    async (id) => {
      await expect(
        call(`/protocols/${id}/answer`, { answeredAt: '2026-12-20' }),
      ).resolves.toMatchObject({ status: 404, answer: { message: 'protocol_not_found' } });
    },
  );
});
