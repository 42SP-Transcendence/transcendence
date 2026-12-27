import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  type INestApplication,
  InternalServerErrorException,
  Post,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';

import { ApiExpressAdapter } from './api-express.adapter';
import { HttpExceptionFilter } from './http-exception.filter';

const unexpectedError = new Error('SELECT password FROM users');

@Controller()
class ErrorController {
  @Get('forbidden')
  forbidden(): never {
    throw new ForbiddenException({ message: 'account_suspended' });
  }

  @Post('body')
  body(): never {
    throw new BadRequestException('Invalid request');
  }

  @Get('unexpected')
  unexpected(): never {
    throw unexpectedError;
  }

  @Get('internal')
  internal(): never {
    throw new InternalServerErrorException({ message: 'database_error' });
  }
}

describe('HttpExceptionFilter', () => {
  let app: INestApplication;
  const logged: unknown[] = [];

  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [ErrorController] }).compile();
    app = module.createNestApplication(new ApiExpressAdapter(), {
      logger: {
        log: () => undefined,
        warn: () => undefined,
        error: (error: unknown) => logged.push(error),
      },
    });
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
  });

  async function request(path: string, init?: RequestInit) {
    const response = await fetch(`${await app.getUrl()}/api/${path}`, init);
    return { status: response.status, body: (await response.json()) as unknown };
  }

  it.each([
    ['forbidden', 403, 'account_suspended'],
    ['missing', 404, 'not_found'],
    ['unexpected', 500, 'internal_error'],
    ['internal', 500, 'internal_error'],
  ])('normalizes %s', async (path, statusCode, message) => {
    await expect(request(path)).resolves.toEqual({
      status: statusCode,
      body: { statusCode, message },
    });
  });

  it('logs unexpected errors with their original details', async () => {
    await request('unexpected');
    expect(logged).toContain(unexpectedError);
  });

  it.each([
    ['{', 'invalid_json'],
    ['{}', 'bad_request'],
  ])('normalizes a POST with body %s', async (body, message) => {
    await expect(
      request('body', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      }),
    ).resolves.toEqual({ status: 400, body: { statusCode: 400, message } });
  });
});
