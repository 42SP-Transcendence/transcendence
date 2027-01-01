import { randomBytes } from 'node:crypto';

const OAUTH_STATE_BYTES = 32;
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

/**
 * Generates the random OAuth state that ties the 42 callback to the browser that started the login.
 */
export function generateOAuthState(): string {
  return randomBytes(OAUTH_STATE_BYTES).toString('base64url');
}
