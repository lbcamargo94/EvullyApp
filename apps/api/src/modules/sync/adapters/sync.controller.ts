import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  syncIdempotencyKeySchema,
  syncPullQuerySchema,
  syncPushInputSchema,
  type SyncPullResult,
  type SyncPushResult,
} from '@evully/contracts';
import type { Actor } from '../../../common/actor';
import { parseInput } from '../../../common/validation';
import { CurrentActor, SessionGuard } from '../../auth/adapters/session.guard';
import { PullChanges, PushChanges } from '../application/sync-profile';

/** Sync protocol (BACKEND.md §7.3). */
@Controller('v1/sync')
@UseGuards(SessionGuard)
export class SyncController {
  constructor(
    @Inject(PushChanges) private readonly pushChanges: PushChanges,
    @Inject(PullChanges) private readonly pullChanges: PullChanges,
  ) {}

  @Post('push')
  @HttpCode(200)
  push(
    @CurrentActor() actor: Actor,
    @Body() body: unknown,
    @Headers('idempotency-key') key: unknown,
  ): Promise<SyncPushResult> {
    return this.pushChanges.execute(
      actor,
      parseInput(syncPushInputSchema, body),
      parseInput(syncIdempotencyKeySchema, key),
    );
  }

  @Get('pull')
  pull(@CurrentActor() actor: Actor, @Query() query: unknown): Promise<SyncPullResult> {
    return this.pullChanges.execute(actor, parseInput(syncPullQuerySchema, query));
  }
}
