import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';

import { HttpExceptionFilter } from '../../../common/http-exception.filter';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe';
import { AuthenticateSession } from '../../auth/application/authenticate-session.use-case';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { authWorld, PASSWORD } from '../../auth/test/auth-world';
import { GetLineMetrics } from '../application/get-line-metrics.use-case';
import { GetLineReport } from '../application/get-line-report.use-case';
import { FakeMetricsRepository, VARIANT_ID } from '../test/fake-metrics.repository';
import { MetricsController } from './metrics.controller';

describe('/lines/variants/:id/metrics', () => {
  let app: INestApplication;
  let cookie: string;

  beforeEach(async () => {
    const world = authWorld();
    await world.register('ana@exemplo.com');
    const session = await world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD });
    cookie = `session=${session.token}`;
    const repository = new FakeMetricsRepository();
    const module = await Test.createTestingModule({
      controllers: [MetricsController],
      providers: [
        SessionGuard,
        { provide: AuthenticateSession, useValue: world.authenticate },
        { provide: GetLineMetrics, useValue: new GetLineMetrics(repository) },
        {
          provide: GetLineReport,
          useValue: new GetLineReport(repository, new GetLineMetrics(repository), {
            render: async () => Buffer.from('%PDF-1.3'),
          }),
        },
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

  async function get(id: string, query: string, session = cookie) {
    const response = await fetch(`${await app.getUrl()}/lines/variants/${id}/metrics${query}`, {
      headers: { cookie: session },
    });
    return { status: response.status, answer: (await response.json()) as unknown };
  }

  const period = '?from=2026-12-15&to=2026-12-15';

  it('answers the metrics of the period', async () => {
    await expect(get(VARIANT_ID, period)).resolves.toMatchObject({
      status: 200,
      answer: { variantId: VARIANT_ID, days: [{ day: '2026-12-15', collected: true }] },
    });
  });

  it('answers the period as a PDF to download', async () => {
    const response = await fetch(
      `${await app.getUrl()}/lines/variants/${VARIANT_ID}/metrics/pdf${period}`,
      { headers: { cookie } },
    );
    const body = Buffer.from(await response.arrayBuffer());

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="linha-8000-10-2026-12-15-a-2026-12-15.pdf"',
    );
    expect(body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('answers 401 without a session', async () => {
    await expect(get(VARIANT_ID, period, '')).resolves.toMatchObject({ status: 401 });
  });

  it('answers 400 for a period longer than 31 days', async () => {
    await expect(get(VARIANT_ID, '?from=2026-11-01&to=2026-12-15')).resolves.toEqual({
      status: 400,
      answer: {
        statusCode: 400,
        message: 'validation_failed',
        issues: [{ field: 'to', code: 'period_too_long' }],
      },
    });
  });

  it.each(['0193a6f2-7c1e-7d4b-9a3e-000000000000', 'abc'])('answers 404 for %s', async (id) => {
    await expect(get(id, period)).resolves.toMatchObject({
      status: 404,
      answer: { message: 'line_variant_not_found' },
    });
  });
});
