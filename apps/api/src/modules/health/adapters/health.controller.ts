import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import type { HealthLive, HealthReady } from '@evully/contracts';
import type { FastifyReply } from 'fastify';
import { CheckReadiness } from '../application/check-readiness';

/** `GET /health/live` and `GET /health/ready` (BACKEND.md §5), outside `/v1`. */
@Controller('health')
export class HealthController {
  constructor(@Inject(CheckReadiness) private readonly readiness: CheckReadiness) {}

  @Get('live')
  live(): HealthLive {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) reply: FastifyReply): Promise<HealthReady> {
    const result = await this.readiness.execute();
    if (result.status !== 'ok') void reply.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
