import 'reflect-metadata';
import helmet from '@fastify/helmet';
import rateLimit, { type errorResponseBuilderContext } from '@fastify/rate-limit';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule, type AppOverrides } from './app.module';
import type { ApiConfig } from './common/config';
import { ProblemDetailsFilter } from './common/problem-details.filter';

/** Builds the API without listening, so tests use the same setup (SECURITY.md §4). */
export async function createApp(
  config: ApiConfig,
  overrides: AppOverrides = {},
): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({ bodyLimit: 1_048_576 });
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(config, overrides),
    adapter,
    {
      logger: config.NODE_ENV === 'test' ? false : ['error', 'warn', 'log'],
    },
  );
  await app.register(helmet);
  // Per-IP ceiling for every route (SECURITY.md §4.2); auth routes have tighter
  // limits of their own (modules/auth/adapters/better-auth.ts).
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    errorResponseBuilder: (_request: unknown, context: errorResponseBuilderContext) => ({
      type: 'about:blank',
      title: 'Too Many Requests',
      status: context.statusCode,
      code: `http.${context.statusCode}`,
    }),
  });
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();
  return app;
}
