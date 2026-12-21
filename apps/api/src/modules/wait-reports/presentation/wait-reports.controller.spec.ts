import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';

import { HttpExceptionFilter } from '../../../common/http-exception.filter';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe';
import { AuthenticateSession } from '../../auth/application/authenticate-session.use-case';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { authWorld, PASSWORD } from '../../auth/test/auth-world';
import { ReportWait } from '../application/report-wait.use-case';
import {
  FakeWaitReportRepository,
  SERVED_STOP_ID,
  VARIANT_ID,
} from '../test/fake-wait-report.repository';
import { WaitReportsController } from './wait-reports.controller';

const body = {
  lineVariantId: VARIANT_ID,
  stopId: SERVED_STOP_ID,
  startedAt: '2026-12-15T23:50:00-03:00',
  endedAt: '2026-12-16T00:20:00-03:00',
  outcome: 'gave_up',
};

describe('POST /wait-reports', () => {
  let app: INestApplication;
  let repository: FakeWaitReportRepository;
  let userId: string;
  let cookie: string;

  beforeEach(async () => {
    const world = authWorld();
    userId = await world.register('ana@exemplo.com');
    const session = await world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD });
    cookie = `session=${session.token}`;
    repository = new FakeWaitReportRepository();
    const module = await Test.createTestingModule({
      controllers: [WaitReportsController],
      providers: [
        SessionGuard,
        { provide: AuthenticateSession, useValue: world.authenticate },
        { provide: ReportWait, useValue: new ReportWait(repository) },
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
   * Posts a body to the endpoint, with the session cookie unless told otherwise, and returns the status and the answer.
   */
  async function post(payload: unknown, session = cookie) {
    const response = await fetch(`${await app.getUrl()}/wait-reports`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: session },
      body: JSON.stringify(payload),
    });
    return { status: response.status, answer: (await response.json()) as unknown };
  }

  it('answers 401 without a session and stores nothing', async () => {
    await expect(post(body, '')).resolves.toMatchObject({
      status: 401,
      answer: { message: 'unauthenticated' },
    });
    expect(repository.stored).toEqual([]);
  });

  it('stores a wait that crosses midnight for the user of the session, with the instants in UTC', async () => {
    const { status, answer } = await post({ ...body, userId: 'bia' });

    expect(status).toBe(201);
    expect(answer).toEqual({
      id: 'report-1',
      lineVariantId: VARIANT_ID,
      stopId: SERVED_STOP_ID,
      startedAt: '2026-12-16T02:50:00.000Z',
      endedAt: '2026-12-16T03:20:00.000Z',
      outcome: 'gave_up',
      createdAt: '2026-12-21T12:00:00.000Z',
    });
    expect(repository.stored[0]?.userId).toBe(userId);
  });

  it('answers 400 with the invalid fields', async () => {
    await expect(
      post({ ...body, stopId: 'abc', endedAt: '2026-12-15T23:40:00-03:00', outcome: undefined }),
    ).resolves.toMatchObject({
      status: 400,
      answer: {
        message: 'validation_failed',
        issues: expect.arrayContaining([
          { field: 'stopId', code: 'stop_invalid' },
          { field: 'outcome', code: 'outcome_required' },
        ]),
      },
    });
    expect(repository.stored).toEqual([]);
  });

  it('answers 400 when the wait ends before it starts', async () => {
    await expect(post({ ...body, endedAt: '2026-12-15T23:40:00-03:00' })).resolves.toMatchObject({
      status: 400,
      answer: { issues: [{ field: 'endedAt', code: 'ended_before_started' }] },
    });
  });

  it('answers 404 for an unknown line variant', async () => {
    await expect(
      post({ ...body, lineVariantId: '0193a6f2-7c1e-7d4b-9a3e-000000000000' }),
    ).resolves.toMatchObject({ status: 404, answer: { message: 'line_variant_not_found' } });
  });

  it('answers 409 for a stop the line does not serve', async () => {
    await expect(post({ ...body, stopId: '123' })).resolves.toMatchObject({
      status: 409,
      answer: { message: 'stop_not_on_line' },
    });
  });
});
