import { FakeProtocolRepository, protocol } from '../test/fake-protocol.repository';
import type { DueReminder } from './ports';
import { SendProtocolReminders } from './send-protocol-reminders.use-case';

const TENTH_DAY = new Date('2026-12-26T12:00:00Z');
const NEXT_DAY = new Date('2026-12-27T12:00:00Z');

/**
 * Builds the use case over the protocols given, with a sender that records each reminder and fails for the ids given.
 */
function setup(protocols = [protocol()], failing = new Set<string>()) {
  const repository = new FakeProtocolRepository(protocols);
  const sent: DueReminder[] = [];
  const reminders = new SendProtocolReminders(repository, {
    /**
     * Records the reminder, or fails like an unreachable SMTP server.
     */
    send: async (reminder) => {
      if (failing.has(reminder.id)) {
        throw new Error('connection refused');
      }
      sent.push(reminder);
    },
  });
  return { repository, reminders, sent, failing };
}

describe('SendProtocolReminders', () => {
  it('reminds on the 10th day and not before', async () => {
    const { reminders, sent } = setup();

    await reminders.execute(new Date('2026-12-25T12:00:00Z'));
    expect(sent).toEqual([]);

    await expect(reminders.execute(TENTH_DAY)).resolves.toEqual({ sent: 1, failures: [] });
    expect(sent).toMatchObject([
      { email: 'ana@exemplo.com', protocolNumber: '2026-0012345', registeredAt: '2026-12-16' },
    ]);
  });

  it('reminds only once, on later days and in runs at the same time', async () => {
    const { reminders, sent } = setup();

    await Promise.all([reminders.execute(TENTH_DAY), reminders.execute(TENTH_DAY)]);
    await reminders.execute(NEXT_DAY);

    expect(sent).toHaveLength(1);
  });

  it('skips the answered and the LAI protocols', async () => {
    const { reminders, sent } = setup([
      protocol({ id: 'answered', answeredAt: '2026-12-20' }),
      protocol({ id: 'lai', channel: 'lai' }),
    ]);

    await reminders.execute(TENTH_DAY);

    expect(sent).toEqual([]);
  });

  it('goes on after a failure and sends the failed one on the next run', async () => {
    const { reminders, sent, failing } = setup(
      [protocol({ id: 'first' }), protocol({ id: 'second' })],
      new Set(['first']),
    );

    await expect(reminders.execute(TENTH_DAY)).resolves.toMatchObject({
      sent: 1,
      failures: [{ protocolId: 'first' }],
    });
    failing.clear();
    await reminders.execute(NEXT_DAY);

    expect(sent.map(({ id }) => id)).toEqual(['second', 'first']);
  });
});
