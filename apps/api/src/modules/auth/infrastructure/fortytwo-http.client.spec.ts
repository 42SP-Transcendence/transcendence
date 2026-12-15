import { FortyTwoLoginFailedError } from '../domain/auth-errors';
import { FortyTwoHttpClient } from './fortytwo-http.client';

type Call = { url: string; init: RequestInit };

/**
 * Builds a fake fetch that answers every request with the given reply and records the requests.
 */
function fakeFetch(reply: () => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetch = (async (input: string, init: RequestInit) => {
    calls.push({ url: input, init });
    return reply();
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

/**
 * Answers with the given status and JSON body.
 */
function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const warnings: string[] = [];

/**
 * Creates a client with test credentials over the given fetch, recording its warnings.
 */
function client(fetch?: typeof globalThis.fetch) {
  return new FortyTwoHttpClient({
    clientId: 'client-id',
    clientSecret: 'client-secret',
    redirectUri: 'https://localhost:8443/api/auth/42/callback',
    fetch,
    logger: { warn: (message: string) => warnings.push(message) },
  });
}

/**
 * Answers the profile request with that display name, as the intranet does.
 */
function profileWithName(displayname: string | null) {
  return fakeFetch(() =>
    json(200, { id: 4242, email: 'ana@exemplo.com', login: 'asouza', displayname }),
  );
}

beforeEach(() => {
  warnings.length = 0;
});

describe('FortyTwoHttpClient', () => {
  it('is off without both credentials', () => {
    const redirectUri = 'https://localhost:8443/api/auth/42/callback';

    expect(client().isEnabled()).toBe(true);
    expect(
      new FortyTwoHttpClient({ clientId: 'id', clientSecret: undefined, redirectUri }).isEnabled(),
    ).toBe(false);
  });

  it('builds the authorization URL with the app, the callback and the state', () => {
    const url = new URL(client().authorizeUrl('state-1'));

    expect(url.origin + url.pathname).toBe('https://api.intra.42.fr/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-id',
      redirect_uri: 'https://localhost:8443/api/auth/42/callback',
      response_type: 'code',
      scope: 'public',
      state: 'state-1',
    });
  });

  it('trades the code for an access token with the client secret', async () => {
    const { fetch, calls } = fakeFetch(() => json(200, { access_token: 'token-1' }));

    await expect(client(fetch).exchangeCode('code-1')).resolves.toBe('token-1');
    expect(calls[0]?.url).toBe('https://api.intra.42.fr/oauth/token');
    expect(calls[0]?.init.method).toBe('POST');
    expect(Object.fromEntries(calls[0]?.init.body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code',
      client_id: 'client-id',
      client_secret: 'client-secret',
      code: 'code-1',
      redirect_uri: 'https://localhost:8443/api/auth/42/callback',
    });
  });

  it('reads the profile with the token, keeping the name or, without one, the login', async () => {
    const { fetch, calls } = fakeFetch(() =>
      json(200, { id: 4242, email: 'Ana@Exemplo.com', login: 'asouza', displayname: 'Ana Souza' }),
    );

    await expect(client(fetch).fetchProfile('token-1')).resolves.toEqual({
      id: '4242',
      email: 'ana@exemplo.com',
      displayName: 'Ana Souza',
    });
    expect(calls[0]?.url).toBe('https://api.intra.42.fr/v2/me');
    expect(calls[0]?.init.headers).toEqual({ Authorization: 'Bearer token-1' });
  });

  it.each([
    ['a missing name', null, 'asouza'],
    ['a name shorter than the sign-up minimum', ' A ', 'asouza'],
    ['a name longer than the sign-up maximum', 'A'.repeat(61), 'asouza'],
    ['a name with spaces around it', '  Ana Souza  ', 'Ana Souza'],
  ])('applies the sign-up rule to %s', async (_label, displayname, expected) => {
    const { fetch } = profileWithName(displayname);

    await expect(client(fetch).fetchProfile('token-1')).resolves.toMatchObject({
      displayName: expected,
    });
  });

  it.each([
    [
      'a refused code',
      () => json(401, { error: 'invalid_grant' }),
      'POST /oauth/token returned 401',
    ],
    [
      'an unexpected body',
      () => json(200, { token: 'x' }),
      'POST /oauth/token returned an unexpected body',
    ],
    [
      'an unreachable intranet',
      () => Promise.reject(new TypeError('fetch failed')),
      'POST /oauth/token could not reach the 42 intranet',
    ],
  ])('fails with FortyTwoLoginFailedError on %s and logs it', async (_label, reply, warning) => {
    const { fetch } = fakeFetch(reply);

    await expect(client(fetch).exchangeCode('code-1')).rejects.toBeInstanceOf(
      FortyTwoLoginFailedError,
    );
    expect(warnings).toEqual([warning]);
  });

  it('never logs the code, the token or the client secret', async () => {
    await client(fakeFetch(() => json(400, {})).fetch)
      .exchangeCode('code-1')
      .catch(() => undefined);
    await client(fakeFetch(() => json(401, {})).fetch)
      .fetchProfile('token-1')
      .catch(() => undefined);

    expect(warnings).toEqual(['POST /oauth/token returned 400', 'GET /v2/me returned 401']);
    expect(warnings.join(' ')).not.toMatch(/code-1|token-1|client-secret/);
  });
});
