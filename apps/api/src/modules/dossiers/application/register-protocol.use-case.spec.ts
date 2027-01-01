import type { NewComplaintProtocol } from '@transcendence/schemas';

import { FakeDossierRepository, OWNER_ID, WAIT_REPORT_ID } from '../test/fake-dossier.repository';
import { GenerateDossier } from './generate-dossier.use-case';
import { RegisterProtocol } from './register-protocol.use-case';

const NOW = new Date('2026-12-18T01:30:00Z');
const protocol: NewComplaintProtocol = {
  channel: 'sp156',
  protocolNumber: '2026-0012345',
  registeredAt: '2026-12-16',
};

/**
 * Builds the use case at 22:30 of 17/12/2026 in São Paulo, over a store whose wait of 15/12 already has its dossier unless told otherwise.
 */
async function setup({ generated = true } = {}) {
  const repository = new FakeDossierRepository();
  if (generated) {
    await new GenerateDossier(repository).execute(OWNER_ID, WAIT_REPORT_ID);
  }
  return { repository, register: new RegisterProtocol(repository, () => NOW) };
}

describe('RegisterProtocol', () => {
  it('keeps the protocol with the dossier of the wait', async () => {
    const { repository, register } = await setup();

    await expect(register.execute(OWNER_ID, WAIT_REPORT_ID, protocol)).resolves.toEqual({
      id: 'protocol-1',
      ...protocol,
      created: true,
    });
    expect(repository.protocols).toMatchObject([{ dossierId: 'dossier-1' }]);
  });

  it('returns the one already kept when the number is registered again', async () => {
    const { repository, register } = await setup();
    await register.execute(OWNER_ID, WAIT_REPORT_ID, protocol);

    await expect(
      register.execute(OWNER_ID, WAIT_REPORT_ID, { ...protocol, registeredAt: '2026-12-17' }),
    ).resolves.toEqual({ id: 'protocol-1', ...protocol, created: false });
    expect(repository.protocols).toHaveLength(1);
  });

  it('keeps the 156 and the LAI protocols of the same dossier', async () => {
    const { repository, register } = await setup();

    await register.execute(OWNER_ID, WAIT_REPORT_ID, protocol);
    await register.execute(OWNER_ID, WAIT_REPORT_ID, { ...protocol, channel: 'lai' });

    expect(repository.protocols.map(({ channel }) => channel)).toEqual(['sp156', 'lai']);
  });

  it.each(['2026-12-15', '2026-12-17'])(
    'accepts a protocol dated %s, from the day of the wait to today in São Paulo',
    async (registeredAt) => {
      const { register } = await setup();

      await expect(
        register.execute(OWNER_ID, WAIT_REPORT_ID, { ...protocol, registeredAt }),
      ).resolves.toMatchObject({ registeredAt, created: true });
    },
  );

  it.each([
    ['2026-12-18', 'registered_in_future'],
    ['2026-12-14', 'registered_before_wait'],
  ])('refuses a protocol dated %s as %s', async (registeredAt, reason) => {
    const { repository, register } = await setup();

    await expect(
      register.execute(OWNER_ID, WAIT_REPORT_ID, { ...protocol, registeredAt }),
    ).rejects.toMatchObject({ reason });
    expect(repository.protocols).toEqual([]);
  });

  it('refuses a wait of another user and a wait without a dossier', async () => {
    const { register } = await setup();
    const { register: early } = await setup({ generated: false });

    await expect(register.execute('bia', WAIT_REPORT_ID, protocol)).rejects.toThrow(
      'wait_report_not_found',
    );
    await expect(early.execute(OWNER_ID, WAIT_REPORT_ID, protocol)).rejects.toThrow(
      'dossier_not_found',
    );
  });
});
