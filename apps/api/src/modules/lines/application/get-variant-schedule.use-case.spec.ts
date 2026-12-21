import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { FakeLineRepository, LINE_8000_10, SCHEDULE_8000_10 } from '../test/fake-line.repository';
import { GetVariantSchedule } from './get-variant-schedule.use-case';

const variantId = LINE_8000_10[0]?.id ?? '';

describe('GetVariantSchedule', () => {
  it('returns the stops and bands of the variant on the day', async () => {
    const repository = new FakeLineRepository();

    await expect(
      new GetVariantSchedule(repository).execute(variantId, '2026-12-21'),
    ).resolves.toEqual(SCHEDULE_8000_10);
    expect(repository.schedules).toEqual([{ variantId, day: '2026-12-21' }]);
  });

  it('refuses an unknown variant', async () => {
    await expect(
      new GetVariantSchedule(new FakeLineRepository()).execute(
        '0193a6f2-7c1e-7d4b-9a3e-000000000000',
        '2026-12-21',
      ),
    ).rejects.toBeInstanceOf(LineVariantNotFoundError);
  });
});
