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

/**
 * Creates a client with test credentials over the given fetch.
 */
function client(fetch?: typeof globalThis.fetch) {
  return new FortyTwoHttpClient({
    clientId: 'client-id',
    clientSecret: 'client-secret',
    redirectUri: 'https://localhost:8443/api/auth/42/callback',
    fetch,
  });
}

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

    const noName = fakeFetch(() =>
      json(200, { id: 4242, email: 'ana@exemplo.com', login: 'asouza', displayname: '' }),
    );
    await expect(client(noName.fetch).fetchProfile('token-1')).resolves.toMatchObject({
      displayName: 'asouza',
    });
  });

  it.each([
    ['a refused code', () => json(401, { error: 'invalid_grant' })],
    ['an unexpected body', () => json(200, { token: 'x' })],
    ['an unreachable intranet', () => Promise.reject(new TypeError('fetch failed'))],
  ])('fails with FortyTwoLoginFailedError on %s', async (_label, reply) => {
    const { fetch } = fakeFetch(reply);

    await expect(client(fetch).exchangeCode('code-1')).rejects.toBeInstanceOf(
      FortyTwoLoginFailedError,
    );
  });
});
