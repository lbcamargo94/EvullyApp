import type { Clock } from '../../../common/ports';
import type { PrivacyRepository } from '../ports/privacy-repository';

const BATCH = 100;

/**
 * Deletes for good the accounts whose grace period ended (BACKEND.md §6,
 * §10). Run by a daily job; returns how many it deleted.
 */
export class PurgeDueAccounts {
  constructor(
    private readonly repository: PrivacyRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<number> {
    const now = this.clock.nowIso();
    let purged = 0;
    for (;;) {
      const due = await this.repository.due(now, BATCH);
      for (const userId of due) {
        if (await this.repository.purge(userId, now)) purged += 1;
      }
      if (due.length < BATCH) return purged;
    }
  }
}
