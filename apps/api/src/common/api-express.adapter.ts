import { BadRequestException } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';

export class ApiExpressAdapter extends ExpressAdapter {
  /** Preserves the JSON parser error code before Nest converts syntax errors to HTTP 400. */
  override mapException(error: unknown): unknown {
    if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed') {
      return new BadRequestException({ message: 'invalid_json' });
    }
    return super.mapException(error);
  }
}
