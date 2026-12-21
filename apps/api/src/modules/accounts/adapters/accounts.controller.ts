import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import type { Me } from '@evully/contracts';
import type { Actor } from '../../../common/actor';
import { CurrentActor, SessionGuard } from '../../auth/adapters/session.guard';
import { GetMe } from '../application/get-me';

@Controller('v1')
@UseGuards(SessionGuard)
export class AccountsController {
  constructor(@Inject(GetMe) private readonly getMe: GetMe) {}

  @Get('me')
  me(@CurrentActor() actor: Actor): Promise<Me> {
    return this.getMe.execute(actor);
  }
}
