import {
  AccountSuspendedError,
  FortyTwoLoginFailedError,
  InvalidCredentialsError,
  UnauthenticatedError,
} from '../domain/auth-errors';
import { authWorld, PASSWORD, suspend } from '../test/auth-world';
import { FakeFortyTwoClient } from '../test/fakes';
import { LogInWithFortyTwo } from './log-in-with-fortytwo.use-case';

/**
 * Builds the use case over the shared auth fakes and a fake 42 client.
 */
function setup() {
  const world = authWorld();
  const fortyTwo = new FakeFortyTwoClient();
  const logIn = new LogInWithFortyTwo(world.users, world.sessions, fortyTwo, world.clock.read);
  return { world, fortyTwo, logIn };
}

describe('LogInWithFortyTwo', () => {
  it('creates an account without password, linked to the 42 profile, and opens a session', async () => {
    const { world, logIn } = setup();

    const session = await logIn.execute('code-1');

    expect(session.user).toMatchObject({ email: 'ana@exemplo.com', displayName: 'Ana Souza' });
    expect(world.users.created).toEqual([
      {
        email: 'ana@exemplo.com',
        displayName: 'Ana Souza',
        passwordHash: null,
        fortytwoId: '4242',
      },
    ]);
    await expect(world.authenticate.execute(session.token)).resolves.toMatchObject({
      id: session.user.id,
    });
  });

  it('links an existing account with the same e-mail, removing its password and ending its sessions', async () => {
    const { world, logIn } = setup();
    const id = await world.register('ana@exemplo.com');
    const intruder = await world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD });

    const session = await logIn.execute('code-1');

    expect(session.user.id).toBe(id);
    expect(world.users.fortytwoLinks.get('4242')).toBe(id);
    expect(world.users.users).toHaveLength(1);
    await expect(
      world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(world.authenticate.execute(intruder.token)).rejects.toBeInstanceOf(
      UnauthenticatedError,
    );
    await expect(world.authenticate.execute(session.token)).resolves.toMatchObject({ id });
  });

  it('finds the linked account by the 42 id even after the e-mail changes there', async () => {
    const { world, fortyTwo, logIn } = setup();
    const first = await logIn.execute('code-1');
    fortyTwo.profile = { ...fortyTwo.profile, email: 'ana.nova@exemplo.com' };

    const second = await logIn.execute('code-2');

    expect(second.user.id).toBe(first.user.id);
    expect(world.users.users).toHaveLength(1);
  });

  it('refuses a suspended account without opening a session', async () => {
    const { world, logIn } = setup();
    suspend(world, await world.register('ana@exemplo.com'));

    await expect(logIn.execute('code-1')).rejects.toBeInstanceOf(AccountSuspendedError);
    expect(world.sessions.sessions).toEqual([]);
  });

  it('refuses a deleted account', async () => {
    const { world, logIn } = setup();
    const id = await world.register('ana@exemplo.com');
    const user = world.users.users.find((stored) => stored.id === id);
    if (user) {
      user.deletedAt = world.clock.now;
    }

    await expect(logIn.execute('code-1')).rejects.toBeInstanceOf(FortyTwoLoginFailedError);
    expect(world.sessions.sessions).toEqual([]);
  });

  it('lets a failure of the 42 intranet through and stores nothing', async () => {
    const { world, fortyTwo, logIn } = setup();
    fortyTwo.failing = true;

    await expect(logIn.execute('code-1')).rejects.toBeInstanceOf(FortyTwoLoginFailedError);
    expect(world.users.created).toEqual([]);
    expect(world.sessions.sessions).toEqual([]);
  });
});
