import 'reflect-metadata';

import { HttpAdapterHost, NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { ApiExpressAdapter } from './common/api-express.adapter';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { ZodValidationPipe } from './common/zod-validation.pipe';
import { loadApiEnvOrExit } from './config/env';

/**
 * Validates the environment, then starts the HTTP API under the `/api` prefix on `API_PORT` (default 3001).
 */
async function bootstrap(): Promise<void> {
  const env = loadApiEnvOrExit();
  const app = await NestFactory.create(AppModule, new ApiExpressAdapter());
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ZodValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
  app.enableShutdownHooks();
  await app.listen(env.API_PORT);
}

void bootstrap();
