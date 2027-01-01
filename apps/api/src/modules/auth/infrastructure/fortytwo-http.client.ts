import { Logger } from '@nestjs/common';
import { DISPLAY_NAME_MAX_LENGTH, displayNameSchema, z } from '@transcendence/schemas';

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
  logger?: Pick<Logger, 'warn'>;
};

/**
 * Keeps the 42 name when it passes the same rule as sign-up, otherwise uses the login, cut to the maximum length.
 */
function displayNameFrom(displayname: string | null | undefined, login: string): string {
  const name = displayNameSchema.safeParse(displayname);
  return name.success ? name.data : login.slice(0, DISPLAY_NAME_MAX_LENGTH);
}

export class FortyTwoHttpClient implements FortyTwoClient {
  private readonly timeoutMs: number;
  private readonly fetch: typeof fetch;
  private readonly logger: Pick<Logger, 'warn'>;

  /**
   * Receives the app credentials registered in the 42 intranet and the callback URL; the login stays off without credentials.
   */
  constructor(private readonly options: FortyTwoClientOptions) {
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetch = options.fetch ?? globalThis.fetch;
    this.logger = options.logger ?? new Logger(FortyTwoHttpClient.name);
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
    const body = await this.request('POST', '/oauth/token', {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: this.options.clientId ?? '',
        client_secret: this.options.clientSecret ?? '',
        code,
        redirect_uri: this.options.redirectUri,
      }),
    });
    return this.parse(tokenSchema, body, 'POST /oauth/token').access_token;
  }

  /**
   * Reads the profile of the person who authorized the app.
   */
  async fetchProfile(accessToken: string): Promise<FortyTwoProfile> {
    const body = await this.request('GET', '/v2/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const profile = this.parse(profileSchema, body, 'GET /v2/me');
    return {
      id: String(profile.id),
      email: profile.email.toLowerCase(),
      displayName: displayNameFrom(profile.displayname, profile.login),
    };
  }

  /**
   * Sends one request with a timeout and returns the JSON body; a failure is logged with method, path and status only, never the code, token or secret.
   */
  private async request(method: 'GET' | 'POST', path: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetch(`${FORTYTWO_BASE_URL}${path}`, {
        ...init,
        method,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      this.logger.warn(`${method} ${path} could not reach the 42 intranet`);
      throw new FortyTwoLoginFailedError();
    }
    if (!response.ok) {
      this.logger.warn(`${method} ${path} returned ${response.status}`);
      throw new FortyTwoLoginFailedError();
    }
    return response.json().catch(() => undefined) as Promise<unknown>;
  }

  /**
   * Checks the body against the expected shape, logging and failing with FortyTwoLoginFailedError when it does not match.
   */
  private parse<T>(schema: z.ZodType<T>, body: unknown, call: string): T {
    const result = schema.safeParse(body);
    if (!result.success) {
      this.logger.warn(`${call} returned an unexpected body`);
      throw new FortyTwoLoginFailedError();
    }
    return result.data;
  }
}
