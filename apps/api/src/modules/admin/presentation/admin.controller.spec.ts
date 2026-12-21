import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AuthenticateSession } from '../../auth/application/authenticate-session.use-case';
import type { Role } from '../../auth/domain/policies';
import { RolesGuard } from '../../auth/presentation/roles.guard';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { type AuthWorld, authWorld, PASSWORD, setRole } from '../../auth/test/auth-world';
import { AdminController } from './admin.controller';

describe('GET /admin/ping', () => {
  let app: INestApplication;
  let world: AuthWorld;

  beforeEach(async () => {
    world = authWorld();
    const module = await Test.createTestingModule({
      controllers: [AdminController],
      providers: [
        SessionGuard,
        RolesGuard,
        { provide: AuthenticateSession, useValue: world.authenticate },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  /**
   * Signs up a person with that role, logs in, and returns the session cookie.
   */
  async function cookieFor(role: Role): Promise<string> {
    const email = `${role}@exemplo.com`;
    setRole(world, await world.register(email), role);
    const session = await world.logIn.execute({ email, password: PASSWORD });
    return `session=${session.token}`;
  }

  /**
   * Calls the endpoint straight, without the frontend, and returns the status and the answer.
   */
  async function ping(cookie: string) {
    const response = await fetch(`${await app.getUrl()}/admin/ping`, { headers: { cookie } });
    return { status: response.status, answer: (await response.json()) as unknown };
  }

  it('answers 401 without a session', async () => {
    await expect(ping('')).resolves.toEqual({
      status: 401,
      answer: { message: 'unauthenticated' },
    });
  });

  it('answers 403 forbidden to user', async () => {
    await expect(ping(await cookieFor('user'))).resolves.toEqual({
      status: 403,
      answer: { message: 'forbidden' },
    });
  });

  it('answers 403 forbidden to moderator', async () => {
    await expect(ping(await cookieFor('moderator'))).resolves.toEqual({
      status: 403,
      answer: { message: 'forbidden' },
    });
  });

  it('answers 200 to admin', async () => {
    await expect(ping(await cookieFor('admin'))).resolves.toEqual({
      status: 200,
      answer: { status: 'ok' },
    });
  });
});
