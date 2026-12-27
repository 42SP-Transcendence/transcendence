import { FakeProtocolRepository, protocol } from '../test/fake-protocol.repository';
import { ListMyProtocols } from './list-my-protocols.use-case';

/**
 * Lists the only protocol of ana at an instant and returns whether it is overdue.
 */
async function overdueAt(now: string, overrides: Parameters<typeof protocol>[0] = {}) {
  const list = new ListMyProtocols(
    new FakeProtocolRepository([protocol(overrides)]),
    () => new Date(now),
  );
  return (await list.execute('ana'))[0]?.overdue;
}

describe('ListMyProtocols', () => {
  it('turns overdue when the 10th day starts in São Paulo', async () => {
    await expect(overdueAt('2026-12-26T02:59:59Z')).resolves.toBe(false);
    await expect(overdueAt('2026-12-26T03:00:00Z')).resolves.toBe(true);
  });

  it.each([{ answeredAt: '2026-12-20' }, { channel: 'lai' as const }])(
    'never calls %j overdue',
    async (overrides) => {
      await expect(overdueAt('2027-02-01T12:00:00Z', overrides)).resolves.toBe(false);
    },
  );

  it('lists only the protocols of the user', async () => {
    const list = new ListMyProtocols(new FakeProtocolRepository(), () => new Date());

    await expect(list.execute('bia')).resolves.toEqual([]);
  });
});
