import type {
  SyncPullQuery,
  SyncPullResult,
  SyncPushChange,
  SyncPushInput,
  SyncPushResult,
} from '@evully/contracts';
import {
  ConflictError,
  isConsentPending,
  NotFoundError,
  resolveSyncChange,
  SYNC_HISTORY_TABLES,
  ValidationError,
} from '@evully/domain';
import type { Actor } from '../../../common/actor';
import type { Clock, IdGenerator } from '../../../common/ports';
import type { DeviceRepository, ProfileRepository } from '../../profiles/ports/profile-repository';
import type { SyncStore, SyncTransaction } from '../ports/sync-store';

export interface SyncDeps {
  store: SyncStore;
  profiles: ProfileRepository;
  devices: DeviceRepository;
  clock: Clock;
  ids: IdGenerator;
}

type PushResult = SyncPushResult['results'][number];

/**
 * Only the account that owns a profile reads or writes its data (BACKEND.md
 * §4.2), and not while it waits for deletion (§6): cancelling it resumes sync.
 * Nor before the terms in force are accepted (§14).
 */
async function ownedProfile(deps: SyncDeps, actor: Actor, profileId: string): Promise<void> {
  if (actor.deletionDueAt !== null) {
    throw new ConflictError('account.deletion_pending', 'The account is waiting for deletion');
  }
  if (isConsentPending(actor.consentVersion)) {
    throw new ConflictError('account.consent_pending', 'The terms in force are not accepted');
  }
  const profile = await deps.profiles.find(profileId);
  if (!profile || profile.ownerUserId !== actor.id || profile.deletedAt !== null) {
    throw new NotFoundError('profile.not_found', 'Profile not found');
  }
}

function profileOf(change: SyncPushChange): string {
  return change.table === 'profiles' ? change.data.id : change.data.profileId;
}

function isDeletion(change: SyncPushChange): boolean {
  return 'deletedAt' in change.data && change.data.deletedAt !== null;
}

/**
 * Applies a device's changes (BACKEND.md §7.3, §7.4) in one transaction:
 * each record gets the next server version; conflicts follow the domain
 * policy and are recorded. The same Idempotency-Key returns the first answer.
 */
export class PushChanges {
  constructor(private readonly deps: SyncDeps) {}

  async execute(actor: Actor, input: SyncPushInput, key: string): Promise<SyncPushResult> {
    await ownedProfile(this.deps, actor, input.profileId);
    const device = await this.deps.devices.find(input.deviceId);
    if (!device || device.userId !== actor.id || device.revoked) {
      throw new NotFoundError('device.not_found', 'Device not found');
    }
    if (input.changes.some((change) => profileOf(change) !== input.profileId)) {
      throw new ValidationError('sync.wrong_profile', 'A change belongs to another profile');
    }
    return this.deps.store.inProfileTransaction(input.profileId, async (tx) => {
      const saved = await tx.receipt(input.deviceId, key);
      if (saved) return saved;
      const results: PushResult[] = [];
      let conflicts = 0;
      for (const change of input.changes) {
        const { result, conflict } = await this.apply(tx, input, change);
        results.push(result);
        if (conflict) conflicts += 1;
      }
      const response = { results, conflicts };
      await tx.saveReceipt({
        deviceId: input.deviceId,
        idempotencyKey: key,
        profileId: input.profileId,
        response,
        now: this.deps.clock.nowIso(),
      });
      return response;
    });
  }

  private async apply(
    tx: SyncTransaction,
    input: SyncPushInput,
    change: SyncPushChange,
  ): Promise<{ result: PushResult; conflict: boolean }> {
    const { table } = change;
    const id = change.data.id;
    const current = await tx.current(table, id);
    if (current && current.profileId !== input.profileId) {
      throw new ConflictError('sync.record_taken', 'The record belongs to another profile');
    }
    const decision = resolveSyncChange(
      current,
      { baseVersion: change.baseVersion, deleted: isDeletion(change) },
      SYNC_HISTORY_TABLES.includes(table),
    );
    if (decision.conflict) {
      await tx.recordConflict({
        id: this.deps.ids.next(),
        profileId: input.profileId,
        table,
        recordId: id,
        deviceId: input.deviceId,
        kind: decision.conflict,
        discarded: decision.apply ? (await tx.read(table, id)).data : change.data,
        now: this.deps.clock.nowIso(),
      });
    }
    if (!decision.apply) {
      const stored = await tx.read(table, id);
      return {
        result: {
          table,
          id,
          serverVersion: stored.serverVersion,
          status: 'rejected',
          current: stored,
        },
        conflict: decision.conflict !== null,
      };
    }
    const serverVersion = await tx.write(table, input.profileId, change.data, input.deviceId);
    return {
      result: { table, id, serverVersion, status: 'applied', current: null },
      conflict: decision.conflict !== null,
    };
  }
}

/** Changes of a profile after the device's cursor (BACKEND.md §7.3). */
export class PullChanges {
  constructor(private readonly deps: SyncDeps) {}

  async execute(actor: Actor, query: SyncPullQuery): Promise<SyncPullResult> {
    await ownedProfile(this.deps, actor, query.profileId);
    return this.deps.store.changesSince(query.profileId, query.cursor, query.limit);
  }
}
