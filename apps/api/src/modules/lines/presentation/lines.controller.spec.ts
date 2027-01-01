import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';

import { HttpExceptionFilter } from '../../../common/http-exception.filter';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe';
import { AuthenticateSession } from '../../auth/application/authenticate-session.use-case';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { authWorld, PASSWORD } from '../../auth/test/auth-world';
import { GetVariantSchedule } from '../application/get-variant-schedule.use-case';
import { SearchLines } from '../application/search-lines.use-case';
import { FakeLineRepository, LINE_8000_10, SCHEDULE_8000_10 } from '../test/fake-line.repository';
import { LinesController } from './lines.controller';

describe('/lines', () => {
  let app: INestApplication;
  let repository: FakeLineRepository;
  let cookie: string;

  beforeEach(async () => {
    const world = authWorld();
    await world.register('ana@exemplo.com');
    const session = await world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD });
    cookie = `session=${session.token}`;
    repository = new FakeLineRepository();
    const module = await Test.createTestingModule({
      controllers: [LinesController],
      providers: [
        SessionGuard,
        { provide: AuthenticateSession, useValue: world.authenticate },
        { provide: SearchLines, useValue: new SearchLines(repository) },
        { provide: GetVariantSchedule, useValue: new GetVariantSchedule(repository) },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  /**
   * Gets the endpoint with the given query string, with the session cookie unless told otherwise, and returns the status and the answer.
   */
  async function get(query: string, session = cookie) {
    const response = await fetch(`${await app.getUrl()}/lines${query}`, {
      headers: { cookie: session },
    });
    return { status: response.status, answer: (await response.json()) as unknown };
  }

  it('answers 401 without a session and searches nothing', async () => {
    await expect(get('?q=8000', '')).resolves.toEqual({
      status: 401,
      answer: { statusCode: 401, message: 'unauthenticated' },
    });
    expect(repository.searches).toEqual([]);
  });

  it('answers the matching lines with their directions', async () => {
    const { status, answer } = await get('?q=%208000%20');

    expect(status).toBe(200);
    expect(answer).toMatchObject([
      { routeId: '8000-10', variants: [{ directionId: 0 }, { directionId: 1 }] },
    ]);
    expect(repository.searches[0]?.query).toBe('8000');
  });

  it('answers 400 for a missing or too short query', async () => {
    await expect(get('')).resolves.toEqual({
      status: 400,
      answer: {
        statusCode: 400,
        message: 'validation_failed',
        issues: [{ field: 'q', code: 'query_required' }],
      },
    });
    await expect(get('?q=8')).resolves.toMatchObject({
      status: 400,
      answer: { issues: [{ field: 'q', code: 'query_too_short' }] },
    });
  });

  describe('GET /lines/variants/:id/schedule', () => {
    const variantId = LINE_8000_10[0]?.id ?? '';

    it('answers 401 without a session', async () => {
      await expect(
        get(`/variants/${variantId}/schedule?day=2026-12-21`, ''),
      ).resolves.toMatchObject({ status: 401 });
    });

    it('answers the stops and bands of the day', async () => {
      await expect(get(`/variants/${variantId}/schedule?day=2026-12-21`)).resolves.toEqual({
        status: 200,
        answer: SCHEDULE_8000_10,
      });
      expect(repository.schedules).toEqual([{ variantId, day: '2026-12-21' }]);
    });

    it('answers 400 without a valid day', async () => {
      await expect(get(`/variants/${variantId}/schedule?day=21-12-2026`)).resolves.toEqual({
        status: 400,
        answer: {
          statusCode: 400,
          message: 'validation_failed',
          issues: [{ field: 'day', code: 'operating_day_invalid' }],
        },
      });
    });

    it.each(['0193a6f2-7c1e-7d4b-9a3e-000000000000', 'not-a-uuid'])(
      'answers 404 for the unknown variant %s',
      async (id) => {
        await expect(get(`/variants/${id}/schedule?day=2026-12-21`)).resolves.toEqual({
          status: 404,
          answer: { statusCode: 404, message: 'line_variant_not_found' },
        });
      },
    );
  });
});
