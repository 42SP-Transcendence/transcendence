import { Controller, Get, Inject, Query, Redirect, Req, Res } from '@nestjs/common';

import { LogInWithFortyTwo } from '../application/log-in-with-fortytwo.use-case';
import { FORTYTWO_CLIENT, type FortyTwoClient } from '../application/ports';
import {
  AccountSuspendedError,
  EmailTakenError,
  FortyTwoLoginFailedError,
} from '../domain/auth-errors';
import { generateOAuthState, OAUTH_STATE_TTL_MS } from '../domain/oauth-state';
import {
  type CookieRequest,
  type CookieResponse,
  readCookie,
  SESSION_COOKIE,
  sessionCookieOptions,
} from './session-cookie';

export const OAUTH_STATE_COOKIE = 'fortytwo_state';

interface RedirectTo {
  url: string;
}

/**
 * Sends the person back to the sign-in page with an error code it translates.
 */
function signInError(code: string): RedirectTo {
  return { url: `/entrar?erro=${code}` };
}

@Controller('auth/42')
export class FortyTwoAuthController {
  /**
   * Receives the 42 intranet client and the use case that logs in with the code it returns.
   */
  constructor(
    @Inject(FORTYTWO_CLIENT) private readonly fortyTwo: FortyTwoClient,
    @Inject(LogInWithFortyTwo) private readonly logInWithFortyTwo: LogInWithFortyTwo,
  ) {}

  /**
   * Starts the login: keeps a random state in a short HttpOnly cookie and redirects to the 42 authorization page.
   */
  @Get()
  @Redirect()
  start(@Res({ passthrough: true }) response: CookieResponse): RedirectTo {
    if (!this.fortyTwo.isEnabled()) {
      return signInError('fortytwo_unavailable');
    }
    const state = generateOAuthState();
    response.cookie(
      OAUTH_STATE_COOKIE,
      state,
      sessionCookieOptions(new Date(Date.now() + OAUTH_STATE_TTL_MS)),
    );
    return { url: this.fortyTwo.authorizeUrl(state) };
  }

  /**
   * Finishes the login: checks the state, opens the session and goes home, or returns to the sign-in page with the error.
   * EmailTakenError comes from two callbacks creating the same account at once, as on a double click.
   */
  @Get('callback')
  @Redirect()
  async callback(
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: CookieResponse,
  ): Promise<RedirectTo> {
    const expectedState = readCookie(request, OAUTH_STATE_COOKIE);
    response.clearCookie(OAUTH_STATE_COOKIE, sessionCookieOptions());
    if (typeof code !== 'string' || typeof state !== 'string' || state !== expectedState) {
      return signInError('fortytwo_login_failed');
    }
    try {
      const session = await this.logInWithFortyTwo.execute(code);
      response.cookie(SESSION_COOKIE, session.token, sessionCookieOptions(session.expiresAt));
      return { url: '/' };
    } catch (error) {
      if (error instanceof AccountSuspendedError) {
        return signInError('account_suspended');
      }
      if (error instanceof FortyTwoLoginFailedError || error instanceof EmailTakenError) {
        return signInError('fortytwo_login_failed');
      }
      throw error;
    }
  }
}
