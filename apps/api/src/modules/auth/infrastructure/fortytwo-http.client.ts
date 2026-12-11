import { z } from '@transcendence/schemas';

import type { FortyTwoClient, FortyTwoProfile } from '../application/ports';
import { FortyTwoLoginFailedError } from '../domain/auth-errors';

const FORTYTWO_BASE_URL = 'https://api.intra.42.fr';

const tokenSchema = z.object({ access_token: z.string().min(1) });

const profileSchema = z.object({
  id: z.number().int(),
  email: z.email(),
  login: z.string().min(1),
  displayname: z.string().nullish(),
});

export type FortyTwoClientOptions = {
  clientId: string | undefined;
  clientSecret: string | undefined;
  redirectUri: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

export class FortyTwoHttpClient implements FortyTwoClient {
  private readonly timeoutMs: number;
  private readonly fetch: typeof fetch;

  /**
   * Receives the app credentials registered in the 42 intranet and the callback URL; the login stays off without credentials.
   */
  constructor(private readonly options: FortyTwoClientOptions) {
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  /**
   * Tells whether the app credentials are set.
   */
  isEnabled(): boolean {
    return Boolean(this.options.clientId && this.options.clientSecret);
  }

  /**
   * Builds the intranet page where the person authorizes the app, carrying the state back to the callback.
   */
  authorizeUrl(state: string): string {
    const url = new URL(`${FORTYTWO_BASE_URL}/oauth/authorize`);
    url.searchParams.set('client_id', this.options.clientId ?? '');
    url.searchParams.set('redirect_uri', this.options.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'public');
    url.searchParams.set('state', state);
    return url.toString();
  }

  /**
   * Trades the code from the callback for an access token, sending the client secret only to the intranet.
   */
  async exchangeCode(code: string): Promise<string> {
    const body = await this.request(`${FORTYTWO_BASE_URL}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: this.options.clientId ?? '',
        client_secret: this.options.clientSecret ?? '',
        code,
        redirect_uri: this.options.redirectUri,
      }),
    });
    return this.parse(tokenSchema, body).access_token;
  }

  /**
   * Reads the profile of the person who authorized the app, using their name or, without one, their login.
   */
  async fetchProfile(accessToken: string): Promise<FortyTwoProfile> {
    const body = await this.request(`${FORTYTWO_BASE_URL}/v2/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const profile = this.parse(profileSchema, body);
    return {
      id: String(profile.id),
      email: profile.email.toLowerCase(),
      displayName: profile.displayname || profile.login,
    };
  }

  /**
   * Sends one request with a timeout and returns the JSON body, turning any failure into FortyTwoLoginFailedError.
   */
  private async request(url: string, init: RequestInit): Promise<unknown> {
    try {
      const response = await this.fetch(url, {
        ...init,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        throw new FortyTwoLoginFailedError();
      }
      return (await response.json()) as unknown;
    } catch {
      throw new FortyTwoLoginFailedError();
    }
  }

  /**
   * Checks the body against the expected shape, failing with FortyTwoLoginFailedError when it does not match.
   */
  private parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const result = schema.safeParse(body);
    if (!result.success) {
      throw new FortyTwoLoginFailedError();
    }
    return result.data;
  }
}
