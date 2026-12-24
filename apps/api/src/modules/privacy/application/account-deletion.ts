import type { AccountDeletion, AccountDeletionConfirm } from '@evully/contracts';
import {
  accountDeletionDueAt,
  assertDeletionCodeUsable,
  canResendDeletionCode,
  ConflictError,
  DELETION_CODE_LENGTH,
  DELETION_CODE_MINUTES,
  deletionCodeExpiresAt,
  NotFoundError,
  ValidationError,
} from '@evully/domain';
import type { Actor } from '../../../common/actor';
import type { Clock } from '../../../common/ports';
import {
  deletionCancelledEmail,
  deletionCodeEmail,
  deletionScheduledEmail,
} from '../../notifications/application/account-emails';
import type { Mailer } from '../ports/mailer';
import type { PrivacyRepository } from '../ports/privacy-repository';
import type { SecretCodes } from '../ports/secret-codes';

export interface DeletionDeps {
  repository: PrivacyRepository;
  codes: SecretCodes;
  mail: Mailer;
  clock: Clock;
}

function notPending(actor: Actor): void {
  if (actor.deletionDueAt !== null) {
    throw new ConflictError('account.deletion_pending', 'The account is waiting for deletion');
  }
}

/**
 * Sends the 6-digit code that confirms the deletion to the account's e-mail
 * (BACKEND.md §6), at most once a minute; a new code replaces the last.
 */
export class SendDeletionCode {
  constructor(private readonly deps: DeletionDeps) {}

  async execute(actor: Actor): Promise<void> {
    const { repository, codes, clock } = this.deps;
    notPending(actor);
    const now = clock.nowIso();
    const last = await repository.findCode(actor.id);
    if (!canResendDeletionCode(last?.sentAt ?? null, now)) {
      throw new ConflictError('account.deletion_code_wait', 'Wait a minute for a new code');
    }
    const code = codes.generate(DELETION_CODE_LENGTH);
    await repository.saveCode(actor.id, {
      codeHash: codes.hash(actor.id, code),
      sentAt: now,
      expiresAt: deletionCodeExpiresAt(now),
      attempts: 0,
    });
    this.deps.mail(deletionCodeEmail(actor.email, code, DELETION_CODE_MINUTES));
  }
}

/**
 * Confirms the deletion with the code: the account is deleted for good after
 * the grace period, and every session ends now. Each wrong code uses one of
 * the attempts.
 */
export class ConfirmAccountDeletion {
  constructor(private readonly deps: DeletionDeps) {}

  async execute(actor: Actor, { code }: AccountDeletionConfirm): Promise<AccountDeletion> {
    const { repository, codes, clock } = this.deps;
    notPending(actor);
    const now = clock.nowIso();
    const sent = await repository.findCode(actor.id);
    assertDeletionCodeUsable(sent, now);
    if (!sent || !codes.matches(actor.id, code, sent.codeHash)) {
      await repository.countAttempt(actor.id);
      throw new ValidationError('account.deletion_code_invalid', 'Invalid or expired code');
    }
    const dueAt = accountDeletionDueAt(now);
    await repository.schedule(actor.id, now, dueAt);
    this.deps.mail(deletionScheduledEmail(actor.email, dueAt));
    return { dueAt };
  }
}

/** Cancels the deletion during the grace period; sync works again. */
export class CancelAccountDeletion {
  constructor(private readonly deps: DeletionDeps) {}

  async execute(actor: Actor): Promise<void> {
    if (!(await this.deps.repository.cancel(actor.id))) {
      throw new NotFoundError('account.deletion_not_found', 'No deletion to cancel');
    }
    this.deps.mail(deletionCancelledEmail(actor.email));
  }
}
