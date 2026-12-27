import { FakeProtocolRepository, PROTOCOL_ID } from '../test/fake-protocol.repository';
import { AnswerProtocol } from './answer-protocol.use-case';

/**
 * Builds the use case at 22:30 of 27/12/2026 in São Paulo, over a protocol registered on 16/12.
 */
function setup() {
  const repository = new FakeProtocolRepository();
  return {
    repository,
    answer: new AnswerProtocol(repository, () => new Date('2026-12-28T01:30:00Z')),
  };
}

describe('AnswerProtocol', () => {
  it.each(['2026-12-16', '2026-12-27'])(
    'accepts an answer on %s, from the registration to today in São Paulo',
    async (answeredAt) => {
      const { repository, answer } = setup();

      await expect(answer.execute('ana', PROTOCOL_ID, answeredAt)).resolves.toMatchObject({
        id: PROTOCOL_ID,
        answeredAt,
        overdue: false,
      });
      expect(repository.protocols[0]?.answeredAt).toBe(answeredAt);
    },
  );

  it('replaces the date marked before', async () => {
    const { repository, answer } = setup();

    await answer.execute('ana', PROTOCOL_ID, '2026-12-20');
    await answer.execute('ana', PROTOCOL_ID, '2026-12-21');

    expect(repository.protocols[0]?.answeredAt).toBe('2026-12-21');
  });

  it.each([
    ['2026-12-28', 'answered_in_future'],
    ['2026-12-15', 'answered_before_registration'],
  ])('refuses an answer on %s as %s', async (answeredAt, reason) => {
    const { repository, answer } = setup();

    await expect(answer.execute('ana', PROTOCOL_ID, answeredAt)).rejects.toMatchObject({ reason });
    expect(repository.protocols[0]?.answeredAt).toBeNull();
  });

  it('refuses a protocol of another user', async () => {
    const { repository, answer } = setup();

    await expect(answer.execute('bia', PROTOCOL_ID, '2026-12-20')).rejects.toThrow(
      'protocol_not_found',
    );
    expect(repository.protocols[0]?.answeredAt).toBeNull();
  });
});
