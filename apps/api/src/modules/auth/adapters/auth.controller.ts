import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ApiConfig } from '../../../common/config';
import { API_CONFIG } from '../../../common/tokens';
import { ACCOUNT_ATTEMPT_WINDOW_SECONDS } from '@evully/domain';
import { AccountThrottle, THROTTLED_AUTH_PATHS } from './account-throttle';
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
    @Inject(AccountThrottle) private readonly throttle: AccountThrottle,
  ) {}

  /** The e-mail of a throttled route, or null when the request is not one. */
  private throttledEmail(request: FastifyRequest): string | null {
    if (request.method !== 'POST') return null;
    const path = new URL(request.url, this.config.API_PUBLIC_URL).pathname;
    if (!THROTTLED_AUTH_PATHS.has(path)) return null;
    const email = (request.body as { email?: unknown } | undefined)?.email;
    return typeof email === 'string' && email.trim() !== '' ? email : null;
  }

  @All('*')
  async handle(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const email = this.throttledEmail(request);
    if (email !== null && !(await this.throttle.attempt(email))) {
      await reply
        .status(429)
        .header('retry-after', String(ACCOUNT_ATTEMPT_WINDOW_SECONDS))
        .send({ code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts for this account.' });
      return;
    }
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
