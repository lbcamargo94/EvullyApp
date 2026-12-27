import 'reflect-metadata';
import helmet from '@fastify/helmet';
import rateLimit, { type errorResponseBuilderContext } from '@fastify/rate-limit';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule, type AppOverrides } from './app.module';
import type { ApiConfig } from './common/config';
import { ProblemDetailsFilter } from './common/problem-details.filter';

/**
 * Production logs are one JSON object per line, without colors, for the
 * container's log driver (BACKEND.md §11); messages never carry personal data.
 */
function loggerFor(config: ApiConfig): false | ConsoleLogger | ('error' | 'warn' | 'log')[] {
  if (config.NODE_ENV === 'test') return false;
  if (config.NODE_ENV === 'production') {
    return new ConsoleLogger({ json: true, colors: false, logLevels: ['error', 'warn', 'log'] });
  }
  return ['error', 'warn', 'log'];
}

/** Builds the API without listening, so tests use the same setup (SECURITY.md §4). */
export async function createApp(
  config: ApiConfig,
  overrides: AppOverrides = {},
): Promise<NestFastifyApplication> {
  // Behind Nginx (deploy/), the client IP comes from X-Forwarded-For, but only
  // when the connection comes from the proxy itself (SECURITY.md §4.2).
  const adapter = new FastifyAdapter({
    bodyLimit: 1_048_576,
    ...(config.TRUST_PROXY.length ? { trustProxy: config.TRUST_PROXY } : {}),
  });
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(config, overrides),
    adapter,
    { logger: loggerFor(config) },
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
