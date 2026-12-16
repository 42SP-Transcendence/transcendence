import type { SignIn } from '@transcendence/schemas';

import { AccountSuspendedError, InvalidCredentialsError } from '../domain/auth-errors';
import { type OpenedSession, openSession } from './open-session';
import type { Clock, PasswordHasher, SessionRepository, UserRepository } from './ports';

export class LogIn {
  /**
   * Receives the user and session repositories, the password hasher and the clock.
   */
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly clock: Clock,
  ) {}

  /**
   * Checks the credentials and opens a new session, storing only the hash of its token.
   */
  async execute(input: SignIn): Promise<OpenedSession> {
    const user = await this.users.findByEmail(input.email);
    if (!user || user.deletedAt || !user.passwordHash) {
      await this.hasher.hash(input.password);
      throw new InvalidCredentialsError();
    }
    if (!(await this.hasher.verify(user.passwordHash, input.password))) {
      throw new InvalidCredentialsError();
    }
    if (user.suspendedAt) {
      throw new AccountSuspendedError();
    }
    return openSession(this.sessions, this.clock, user);
  }
}
