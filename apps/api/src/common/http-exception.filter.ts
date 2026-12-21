import { STATUS_CODES } from 'node:http';

import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.adapterHost;
    const response = host.switchToHttp().getResponse();
    const statusCode = exception instanceof HttpException ? exception.getStatus() : 500;

    if (statusCode >= 500) {
      this.logger.error(exception);
    }
    if (httpAdapter.isHeadersSent(response)) {
      httpAdapter.end(response);
      return;
    }

    if (statusCode >= 500 || !(exception instanceof HttpException)) {
      httpAdapter.reply(response, { statusCode, message: 'internal_error' }, statusCode);
      return;
    }

    const payload = exception.getResponse();
    const code =
      typeof payload === 'string' ? payload : 'message' in payload ? payload.message : null;
    const message =
      typeof code === 'string' && /^[a-z][a-z0-9_]*$/.test(code)
        ? code
        : (STATUS_CODES[statusCode] ?? 'http_error').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const issues = typeof payload === 'object' && 'issues' in payload ? payload.issues : undefined;
    httpAdapter.reply(
      response,
      { statusCode, message, ...(Array.isArray(issues) && { issues }) },
      statusCode,
    );
  }
}
