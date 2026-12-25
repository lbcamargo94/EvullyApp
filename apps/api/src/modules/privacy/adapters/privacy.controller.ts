import { Body, Controller, Delete, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import {
  accountDeletionConfirmSchema,
  consentInputSchema,
  type AccountDeletion,
  type AccountExport,
} from '@evully/contracts';
import type { Actor } from '../../../common/actor';
import { parseInput } from '../../../common/validation';
import { CurrentActor, SessionGuard } from '../../auth/adapters/session.guard';
import {
  CancelAccountDeletion,
  ConfirmAccountDeletion,
  SendDeletionCode,
} from '../application/account-deletion';
import { AcceptConsent } from '../application/accept-consent';
import { ExportAccount } from '../application/export-account';

/** Data export, consents and account deletion (BACKEND.md §6, §14). */
@Controller('v1/account')
@UseGuards(SessionGuard)
export class PrivacyController {
  constructor(
    @Inject(ExportAccount) private readonly exportAccount: ExportAccount,
    @Inject(SendDeletionCode) private readonly sendCode: SendDeletionCode,
    @Inject(ConfirmAccountDeletion) private readonly confirm: ConfirmAccountDeletion,
    @Inject(CancelAccountDeletion) private readonly cancel: CancelAccountDeletion,
    @Inject(AcceptConsent) private readonly accept: AcceptConsent,
  ) {}

  @Get('export')
  export(@CurrentActor() actor: Actor): Promise<AccountExport> {
    return this.exportAccount.execute(actor);
  }

  @Post('consents')
  @HttpCode(204)
  consent(@CurrentActor() actor: Actor, @Body() body: unknown): Promise<void> {
    return this.accept.execute(actor, parseInput(consentInputSchema, body));
  }

  @Post('deletion/code')
  @HttpCode(204)
  code(@CurrentActor() actor: Actor): Promise<void> {
    return this.sendCode.execute(actor);
  }

  @Post('deletion')
  @HttpCode(200)
  delete(@CurrentActor() actor: Actor, @Body() body: unknown): Promise<AccountDeletion> {
    return this.confirm.execute(actor, parseInput(accountDeletionConfirmSchema, body));
  }

  @Delete('deletion')
  @HttpCode(204)
  undo(@CurrentActor() actor: Actor): Promise<void> {
    return this.cancel.execute(actor);
  }
}
