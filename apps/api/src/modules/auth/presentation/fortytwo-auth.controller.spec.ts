import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { LogInWithFortyTwo } from '../application/log-in-with-fortytwo.use-case';
import { FORTYTWO_CLIENT } from '../application/ports';
import { type AuthWorld, authWorld, suspend } from '../test/auth-world';
import { FakeFortyTwoClient } from '../test/fakes';
import { FortyTwoAuthController, OAUTH_STATE_COOKIE } from './fortytwo-auth.controller';

describe('GET /auth/42', () => {
  let app: INestApplication;
  let world: AuthWorld;
  let fortyTwo: FakeFortyTwoClient;

  beforeEach(async () => {
    world = authWorld();
    fortyTwo = new FakeFortyTwoClient();
    const module = await Test.createTestingModule({
      controllers: [FortyTwoAuthController],
      providers: [
        { provide: FORTYTWO_CLIENT, useValue: fortyTwo },
        {
          provide: LogInWithFortyTwo,
          useValue: new LogInWithFortyTwo(world.users, world.sessions, fortyTwo, world.clock.read),
        },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  /**
   * Calls a path without following the redirect and returns where it points and the cookies it sets.
   */
  async function get(path: string, cookie = '') {
    const response = await fetch(`${await app.getUrl()}${path}`, {
      headers: { cookie },
      redirect: 'manual',
    });
    return {
      status: response.status,
      location: response.headers.get('location'),
      cookies: response.headers.getSetCookie(),
    };
  }

  /**
   * Starts the login and returns the state it stored in the cookie.
   */
  async function start(): Promise<string> {
    const { cookies } = await get('/auth/42');
    const stateCookie = cookies.find((cookie) => cookie.startsWith(`${OAUTH_STATE_COOKIE}=`));
    return stateCookie?.split(';')[0]?.split('=')[1] ?? '';
  }

  it('redirects to the 42 with a random state kept in an HttpOnly cookie', async () => {
    const { status, location, cookies } = await get('/auth/42');
    const state = new URL(location ?? '').searchParams.get('state');

    expect(status).toBe(302);
    expect(state).toMatch(/^[\w-]{43}$/);
    expect(cookies).toEqual([expect.stringContaining(`${OAUTH_STATE_COOKIE}=${state};`)]);
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('SameSite=Lax');
  });

  it('sends back to the sign-in page when the 42 login is not configured', async () => {
    fortyTwo.enabled = false;

    await expect(get('/auth/42')).resolves.toMatchObject({
      status: 302,
      location: '/entrar?erro=fortytwo_unavailable',
      cookies: [],
    });
  });

  it('opens the session and goes home when the state matches', async () => {
    const state = await start();

    const { status, location, cookies } = await get(
      `/auth/42/callback?code=code-1&state=${state}`,
      `${OAUTH_STATE_COOKIE}=${state}`,
    );

    expect(status).toBe(302);
    expect(location).toBe('/');
    expect(cookies).toEqual([
      expect.stringMatching(new RegExp(`^${OAUTH_STATE_COOKIE}=;`)),
      expect.stringMatching(/^session=[\w-]+;.*HttpOnly/),
    ]);
    expect(world.sessions.sessions).toHaveLength(1);
  });

  it.each([
    ['a different state', 'code=code-1&state=forjado', true],
    ['no state cookie', 'code=code-1&state=STATE', false],
    ['no code, as when the person denies access', 'error=access_denied&state=STATE', true],
  ])('refuses %s without asking the 42', async (_label, query, withCookie) => {
    const state = await start();

    await expect(
      get(
        `/auth/42/callback?${query.replace('STATE', state)}`,
        withCookie ? `${OAUTH_STATE_COOKIE}=${state}` : '',
      ),
    ).resolves.toMatchObject({ status: 302, location: '/entrar?erro=fortytwo_login_failed' });
    expect(fortyTwo.codes).toEqual([]);
    expect(world.sessions.sessions).toEqual([]);
  });

  it('sends back with account_suspended for a suspended account', async () => {
    suspend(world, await world.register('ana@exemplo.com'));
    const state = await start();

    await expect(
      get(`/auth/42/callback?code=code-1&state=${state}`, `${OAUTH_STATE_COOKIE}=${state}`),
    ).resolves.toMatchObject({ status: 302, location: '/entrar?erro=account_suspended' });
  });

  it('sends back with fortytwo_login_failed when another callback created the account first', async () => {
    await world.register('ana@exemplo.com');
    world.users.lookupsSeeNothing = true;
    const state = await start();

    await expect(
      get(`/auth/42/callback?code=code-1&state=${state}`, `${OAUTH_STATE_COOKIE}=${state}`),
    ).resolves.toMatchObject({ status: 302, location: '/entrar?erro=fortytwo_login_failed' });
  });

  it('sends back with fortytwo_login_failed when the 42 refuses the code', async () => {
    fortyTwo.failing = true;
    const state = await start();

    await expect(
      get(`/auth/42/callback?code=code-1&state=${state}`, `${OAUTH_STATE_COOKIE}=${state}`),
    ).resolves.toMatchObject({ status: 302, location: '/entrar?erro=fortytwo_login_failed' });
  });
});
