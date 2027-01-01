import type { AuthUser } from '@transcendence/schemas';

import { generateSessionToken, hashSessionToken, SESSION_TTL_MS } from '../domain/session-token';
import { toAuthUser } from './auth-user';
import type { Clock, SessionRepository, StoredUser } from './ports';

export interface OpenedSession {
  user: AuthUser;
  token: string;
  expiresAt: Date;
}

/**
 * Opens a new session for the user, storing only the hash of its token; shared by every way of logging in.
 */
export async function openSession(
  sessions: SessionRepository,
  clock: Clock,
  user: StoredUser,
): Promise<OpenedSession> {
  const token = generateSessionToken();
  const expiresAt = new Date(clock().getTime() + SESSION_TTL_MS);
  await sessions.create({ userId: user.id, tokenHash: hashSessionToken(token), expiresAt });
  return { user: toAuthUser(user), token, expiresAt };
}
