import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ApiConfig } from '../../../common/config';
import { API_CONFIG } from '../../../common/tokens';
import { AUTH, type Auth } from './better-auth';
import { headersOf } from './request-headers';

/**
 * `/v1/auth/*` is served by Better Auth, in its own response format
 * (BACKEND.md §6); every other route uses ProblemDetails.
 */
@Controller('v1/auth')
export class AuthController {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @All('*')
  async handle(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const response = await this.auth.handler(
      new Request(new URL(request.url, this.config.API_PUBLIC_URL), {
        method: request.method,
        headers: headersOf(request),
        body: hasBody && request.body !== undefined ? JSON.stringify(request.body) : null,
      }),
    );
    void reply.status(response.status);
    response.headers.forEach((value, name) => {
      if (name !== 'set-cookie') void reply.header(name, value);
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) void reply.header('set-cookie', cookies);
    await reply.send(await response.text());
  }
}
