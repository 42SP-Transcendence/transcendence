import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Subject } from 'rxjs';

import { HttpExceptionFilter } from '../../../common/http-exception.filter';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe';
import { AuthenticateSession } from '../../auth/application/authenticate-session.use-case';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { authWorld, PASSWORD } from '../../auth/test/auth-world';
import { ListMyMonitoring } from '../application/list-my-monitoring.use-case';
import { RequestMonitoring } from '../application/request-monitoring.use-case';
import { WatchMyMonitoring } from '../application/watch-my-monitoring.use-case';
import { FakeMonitoringRepository, VARIANT_ID } from '../test/fake-monitoring.repository';
import { MonitoringController } from './monitoring.controller';

const body = { lineVariantId: VARIANT_ID, operatingDay: '2026-12-01' };

describe('/monitoring-requests', () => {
  let app: INestApplication;
  let repository: FakeMonitoringRepository;
  let changes: Subject<string | null>;
  let userId: string;
  let cookie: string;

  beforeEach(async () => {
    const world = authWorld();
    userId = await world.register('ana@exemplo.com');
    const session = await world.logIn.execute({ email: 'ana@exemplo.com', password: PASSWORD });
    cookie = `session=${session.token}`;
    repository = new FakeMonitoringRepository();
    changes = new Subject();
    const module = await Test.createTestingModule({
      controllers: [MonitoringController],
      providers: [
        SessionGuard,
        { provide: AuthenticateSession, useValue: world.authenticate },
        {
          provide: RequestMonitoring,
          useValue: new RequestMonitoring(repository, () => new Date('2026-12-01T15:00:00Z')),
        },
        { provide: ListMyMonitoring, useValue: new ListMyMonitoring(repository) },
        {
          provide: WatchMyMonitoring,
          useValue: new WatchMyMonitoring(
            new ListMyMonitoring(repository),
            repository,
            changes,
            () => undefined,
          ),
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

  /**
   * Posts a body to the endpoint, with the session cookie unless told otherwise, and returns the status and the answer.
   */
  async function post(payload: unknown, session = cookie) {
    const response = await fetch(`${await app.getUrl()}/monitoring-requests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: session },
      body: JSON.stringify(payload),
    });
    return { status: response.status, answer: (await response.json()) as unknown };
  }

  it('answers 401 without a session and stores nothing', async () => {
    await expect(post(body, '')).resolves.toEqual({
      status: 401,
      answer: { statusCode: 401, message: 'unauthenticated' },
    });
    expect(repository.received).toEqual([]);
  });

  it('requests for the user of the session, ignoring a userId in the body', async () => {
    const { status, answer } = await post({ ...body, userId: 'bia' });

    expect(status).toBe(200);
    expect(answer).toEqual({
      id: 'request-1',
      collectionJobId: 'job-1',
      ...body,
      created: true,
    });
    expect(repository.received[0]?.userId).toBe(userId);
  });

  it('answers the same request with created false when repeated', async () => {
    await post(body);

    await expect(post(body)).resolves.toMatchObject({
      status: 200,
      answer: { id: 'request-1', collectionJobId: 'job-1', created: false },
    });
  });

  it('answers 400 with the invalid fields', async () => {
    await expect(post({ lineVariantId: 'x' })).resolves.toEqual({
      status: 400,
      answer: {
        statusCode: 400,
        message: 'validation_failed',
        issues: [
          { field: 'lineVariantId', code: 'line_variant_invalid' },
          { field: 'operatingDay', code: 'operating_day_required' },
        ],
      },
    });
  });

  it('answers 404 for an unknown line variant', async () => {
    await expect(
      post({ ...body, lineVariantId: '0193a6f2-7c1e-7d4b-9a3e-000000000000' }),
    ).resolves.toEqual({
      status: 404,
      answer: { statusCode: 404, message: 'line_variant_not_found' },
    });
  });

  it('answers 409 when the day is over', async () => {
    await expect(post({ ...body, operatingDay: '2026-11-30' })).resolves.toEqual({
      status: 409,
      answer: { statusCode: 409, message: 'collection_day_over' },
    });
  });

  it('answers 400 for a day more than 7 days ahead', async () => {
    await expect(post({ ...body, operatingDay: '2026-12-09' })).resolves.toEqual({
      status: 400,
      answer: { statusCode: 400, message: 'operating_day_too_far' },
    });
  });

  it('answers 409 for a sixth open request', async () => {
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) {
      await post({ ...body, operatingDay: day });
    }

    await expect(post({ ...body, operatingDay: '2026-12-06' })).resolves.toEqual({
      status: 409,
      answer: { statusCode: 409, message: 'too_many_open_requests' },
    });
  });

  it('answers 409 when the collector is full', async () => {
    for (let i = 0; i < 150; i += 1) {
      repository.jobs.set(`variant-${i}|2026-12-01`, `job-${i}`);
    }

    await expect(post(body)).resolves.toEqual({
      status: 409,
      answer: { statusCode: 409, message: 'collector_full' },
    });
  });

  /**
   * Reads the person's requests, with the session cookie unless told otherwise, and returns the status and the answer.
   */
  async function list(session = cookie) {
    const response = await fetch(`${await app.getUrl()}/monitoring-requests`, {
      headers: { cookie: session },
    });
    return { status: response.status, answer: (await response.json()) as unknown };
  }

  it('answers 401 to a listing without a session', async () => {
    await expect(list('')).resolves.toEqual({
      status: 401,
      answer: { statusCode: 401, message: 'unauthenticated' },
    });
  });

  it('lists the requests of the session with the collection status', async () => {
    await post(body);
    await post({ ...body, operatingDay: '2026-12-02' });
    repository.statuses.set(`${VARIANT_ID}|2026-12-01`, 'running');

    await expect(list()).resolves.toEqual({
      status: 200,
      answer: [
        expect.objectContaining({ id: 'request-2', operatingDay: '2026-12-02', status: 'pending' }),
        expect.objectContaining({ id: 'request-1', operatingDay: '2026-12-01', status: 'running' }),
      ],
    });
  });

  /**
   * Opens the event stream with the session cookie and returns its response and a function that reads until the text shows up.
   */
  async function openStream() {
    const response = await fetch(`${await app.getUrl()}/monitoring-requests/stream`, {
      headers: { cookie },
    });
    const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
    let received = '';
    const readUntil = async (text: string) => {
      while (!received.includes(text)) {
        const chunk = await reader?.read();
        if (!chunk || chunk.done) {
          throw new Error(`stream ended before "${text}": ${received}`);
        }
        received += chunk.value;
      }
      return received;
    };
    return { response, reader, readUntil };
  }

  it('answers 401 to a stream without a session', async () => {
    const response = await fetch(`${await app.getUrl()}/monitoring-requests/stream`);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ statusCode: 401, message: 'unauthenticated' });
  });

  it('sends the same update to two open tabs', async () => {
    await post(body);
    const tabs = await Promise.all([openStream(), openStream()]);
    for (const { response, readUntil } of tabs) {
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      expect(await readUntil('"status":"pending"')).toContain('event: requests');
    }

    repository.statuses.set(`${VARIANT_ID}|2026-12-01`, 'running');
    changes.next('job-1');

    for (const { reader, readUntil } of tabs) {
      expect(await readUntil('"status":"running"')).toContain('"id":"request-1"');
      await reader?.cancel();
    }
  });
});
