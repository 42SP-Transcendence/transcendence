import { AccountSuspendedError, FortyTwoLoginFailedError } from '../domain/auth-errors';
import { type OpenedSession, openSession } from './open-session';
import type {
  Clock,
  FortyTwoClient,
  FortyTwoProfile,
  SessionRepository,
  StoredUser,
  UserRepository,
} from './ports';

export class LogInWithFortyTwo {
  /**
   * Receives the user and session repositories, the 42 intranet client and the clock.
   */
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly fortyTwo: FortyTwoClient,
    private readonly clock: Clock,
  ) {}

  /**
   * Trades the code from the 42 callback for the person's profile, finds or creates their account and opens a session.
   */
  async execute(code: string): Promise<OpenedSession> {
    const accessToken = await this.fortyTwo.exchangeCode(code);
    const profile = await this.fortyTwo.fetchProfile(accessToken);
    const user = await this.findOrCreate(profile);
    if (user.deletedAt) {
      throw new FortyTwoLoginFailedError();
    }
    if (user.suspendedAt) {
      throw new AccountSuspendedError();
    }
    return openSession(this.sessions, this.clock, user);
  }

  /**
   * Returns the account already linked to the 42 profile, else links the account with the same e-mail, else creates one without a password.
   * Sign-up never verified that e-mail, so linking removes the password and ends the open sessions: whoever registered it without owning it loses access.
   */
  private async findOrCreate(profile: FortyTwoProfile): Promise<StoredUser> {
    const linked = await this.users.findByFortytwoId(profile.id);
    if (linked) {
      return linked;
    }
    const sameEmail = await this.users.findByEmail(profile.email);
    if (sameEmail) {
      const user = await this.users.linkFortytwo(sameEmail.id, profile.id);
      await this.sessions.deleteByUserId(user.id);
      return user;
    }
    return this.users.create({
      email: profile.email,
      displayName: profile.displayName,
      passwordHash: null,
      fortytwoId: profile.id,
    });
  }
}
