import {
  ACCOUNT_EXPORT_FORMAT,
  SYNC_BATCH_LIMIT,
  type AccountExport,
  type SyncNotice,
  type SyncPulledChange,
} from '@evully/contracts';
import { NotFoundError } from '@evully/domain';
import type { Actor } from '../../../common/actor';
import type { Clock } from '../../../common/ports';
import type { HouseholdRepository } from '../../accounts/ports/household-repository';
import type { ProfileRepository } from '../../profiles/ports/profile-repository';
import type { SyncStore } from '../../sync/ports/sync-store';
import type { PrivacyRepository } from '../ports/privacy-repository';

export interface ExportDeps {
  repository: PrivacyRepository;
  households: HouseholdRepository;
  profiles: ProfileRepository;
  store: SyncStore;
  clock: Clock;
}

/**
 * Everything the server keeps about the account, as JSON (LGPD art. 18,
 * BACKEND.md §14): the account, its households, its consents, and each of its profiles
 * with every record and notice. Also works while a deletion waits.
 */
export class ExportAccount {
  constructor(private readonly deps: ExportDeps) {}

  async execute(actor: Actor): Promise<AccountExport> {
    const { repository, households, profiles, clock } = this.deps;
    const account = await repository.account(actor.id);
    if (!account) throw new NotFoundError('account.not_found', 'Account not found');
    const owned = await profiles.listOwnedBy(actor.id);
    const exported: AccountExport['profiles'] = [];
    for (const profile of owned) {
      exported.push({
        profileId: profile.id,
        householdId: profile.householdId,
        connectedAt: profile.createdAt,
        ...(await this.recordsOf(profile.id)),
      });
    }
    return {
      format: ACCOUNT_EXPORT_FORMAT,
      version: 1,
      exportedAt: clock.nowIso(),
      account,
      households: await households.listForUser(actor.id),
      consents: (await repository.consents(actor.id)).map(({ document, version, acceptedAt }) => ({
        document,
        version,
        acceptedAt,
      })),
      profiles: exported,
    };
  }

  private async recordsOf(
    profileId: string,
  ): Promise<{ records: SyncPulledChange[]; notices: SyncNotice[] }> {
    const records: SyncPulledChange[] = [];
    const notices: SyncNotice[] = [];
    let cursor = 0;
    for (;;) {
      const page = await this.deps.store.changesSince(profileId, cursor, SYNC_BATCH_LIMIT);
      records.push(...page.changes);
      notices.push(...page.notices);
      if (!page.hasMore || page.nextCursor === cursor) return { records, notices };
      cursor = page.nextCursor;
    }
  }
}
