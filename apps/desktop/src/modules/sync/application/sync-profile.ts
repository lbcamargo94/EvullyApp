import {
  SYNC_BATCH_LIMIT,
  type AccountDismissNoticeInput,
  type AccountDownloadInput,
  type AccountRemoteProfile,
  type AccountSignInInput,
  type AccountSyncNotice,
  type SyncNotice,
  type SyncPulledChange,
  type SyncPushChange,
} from '@evully/contracts';
import {
  ConflictError,
  DESKTOP_DEVICE_NAME,
  DomainError,
  NotFoundError,
  ValidationError,
} from '@evully/domain';
import type { AccountApi, SyncAck } from '../ports/account-ports';
import {
  availableGuard,
  signInWithGoogle,
  signOutQuietly,
  type AccountDeps,
} from './manage-account';

/** Request bodies stay under the API's 1 MB limit. */
const PUSH_MAX_BYTES = 800_000;
/** Bounds one sync, even if the app keeps changing rows while it runs. */
const MAX_PUSH_BATCHES = 20;
const MAX_PULL_PAGES = 200;

/** How long the session of a Google listing waits for the download that follows. */
const HELD_SESSION_MS = 10 * 60_000;

/** Takes changes in order until the batch would pass the size limit; never fewer than one. */
function fitBatch(changes: SyncPushChange[]): SyncPushChange[] {
  let bytes = 0;
  const batch: SyncPushChange[] = [];
  for (const change of changes) {
    bytes += JSON.stringify(change).length;
    if (batch.length && bytes > PUSH_MAX_BYTES) break;
    batch.push(change);
  }
  return batch;
}

/** Every change after the cursor, all pages (BACKEND.md §7.3). */
async function pullAll(
  api: AccountApi,
  token: string,
  profileId: string,
  start: number,
): Promise<{ changes: SyncPulledChange[]; notices: SyncNotice[]; cursor: number }> {
  const changes: SyncPulledChange[] = [];
  const notices: SyncNotice[] = [];
  let cursor = start;
  for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
    const result = await api.pull(token, profileId, cursor);
    changes.push(...result.changes);
    notices.push(...result.notices);
    cursor = result.nextCursor;
    if (!result.hasMore) break;
  }
  return { changes, notices, cursor };
}

/**
 * Syncs one connected profile (BACKEND.md §7.3): sends the pending records in
 * batches, then receives everything after the cursor and applies it in one
 * transaction. Runs once at a time per profile; a second call joins the first.
 * A failure is recorded as a code on the connection, shown in the account
 * section; an expired session removes the token so the section asks to sign in.
 */
export class SyncProfile {
  private readonly running = new Map<string, Promise<void>>();

  constructor(private readonly deps: AccountDeps) {}

  execute(profileId: string): Promise<void> {
    availableGuard(this.deps);
    const current = this.running.get(profileId);
    if (current) return current;
    const run = this.run(profileId).finally(() => this.running.delete(profileId));
    this.running.set(profileId, run);
    return run;
  }

  /** Resolves when no sync is running (before closing the database). */
  async whenIdle(): Promise<void> {
    while (this.running.size) await Promise.allSettled([...this.running.values()]);
  }

  private async run(profileId: string): Promise<void> {
    const { connections, tokens, clock } = this.deps;
    const connection = await connections.find(profileId);
    if (!connection) throw new NotFoundError('account.not_connected', 'Profile is not connected');
    const token = await tokens.read(profileId);
    if (token === null) {
      await connections.failed(profileId, 'account.session_expired');
      return;
    }
    try {
      await this.push(profileId, connection.deviceId, token);
      const pulled = await pullAll(this.deps.api, token, profileId, connection.pullCursor ?? 0);
      await this.deps.store.applyRemote(profileId, pulled.changes, pulled.notices, pulled.cursor);
      await connections.finished(profileId, clock.nowIso());
    } catch (error) {
      const code = error instanceof DomainError ? error.code : 'account.sync_failed';
      if (code === 'account.session_expired') await tokens.remove(profileId);
      await connections.failed(profileId, code);
      // Expected failures (offline, expired) are in the status; others go to the log.
      if (!(error instanceof DomainError)) throw error;
    }
  }

  private async push(profileId: string, deviceId: string, token: string): Promise<void> {
    const { api, store, ids } = this.deps;
    for (let round = 0; round < MAX_PUSH_BATCHES; round += 1) {
      const pending = await store.pending(profileId, SYNC_BATCH_LIMIT);
      if (!pending.length) return;
      const changes = fitBatch(pending);
      const result = await api.push(token, { profileId, deviceId, changes }, ids.next());
      const answers = new Map(result.results.map((r) => [`${r.table}:${r.id}`, r]));
      const acks: SyncAck[] = [];
      for (const change of changes) {
        const answer = answers.get(`${change.table}:${change.data.id}`);
        if (answer)
          acks.push({ change, serverVersion: answer.serverVersion, current: answer.current });
      }
      await store.acknowledge(acks);
    }
  }
}

/** Notices of a connected profile not dismissed yet (BACKEND.md §7.4). */
export class ListSyncNotices {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<AccountSyncNotice[]> {
    availableGuard(this.deps);
    return this.deps.store.notices(profileId);
  }
}

/** "Entendi": the notice leaves the list of this computer only. */
export class DismissSyncNotice {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId, noticeId }: AccountDismissNoticeInput): Promise<void> {
    availableGuard(this.deps);
    await this.deps.store.dismissNotice(profileId, noticeId);
  }
}

/** Syncs every connected profile that has a session; one failure never stops the others. */
export async function syncAllProfiles(
  deps: AccountDeps,
  sync: SyncProfile,
  onError: (error: unknown) => void,
): Promise<void> {
  if (!deps.available) return;
  for (const profileId of await deps.connections.listProfileIds()) {
    if ((await deps.tokens.read(profileId)) === null) continue;
    await sync.execute(profileId).catch(onError);
  }
}

/** The account's profiles that are not on this computer yet, by name. */
async function remoteProfiles(deps: AccountDeps, token: string): Promise<AccountRemoteProfile[]> {
  const remote: AccountRemoteProfile[] = [];
  for (const profile of await deps.api.listProfiles(token)) {
    // A profile whose data never synced has no name, and nothing to download.
    if (profile.name === null || (await deps.store.hasProfile(profile.profileId))) continue;
    remote.push({ profileId: profile.profileId, name: profile.name });
  }
  return remote;
}

/** Signs in with e-mail and password, lists, and ends the session. */
export class ListAccountProfiles {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ email, password }: AccountSignInInput): Promise<AccountRemoteProfile[]> {
    availableGuard(this.deps);
    const token = await this.deps.api.signIn(email, password);
    try {
      return await remoteProfiles(this.deps, token);
    } finally {
      await signOutQuietly(this.deps.api, token);
    }
  }
}

/**
 * The session of the last Google listing, kept in main's memory only, so the
 * download that follows does not open the browser again. It is taken once,
 * lasts 10 minutes, and a newer listing ends the older session.
 */
export class HeldGoogleSession {
  private held: { token: string; until: number } | null = null;

  constructor(private readonly deps: AccountDeps) {}

  async keep(token: string): Promise<void> {
    await this.release();
    this.held = { token, until: Date.parse(this.deps.clock.nowIso()) + HELD_SESSION_MS };
  }

  /** The held token if still fresh; an expired one is ended. */
  async take(): Promise<string | null> {
    const held = this.held;
    this.held = null;
    if (!held) return null;
    if (Date.parse(this.deps.clock.nowIso()) <= held.until) return held.token;
    await signOutQuietly(this.deps.api, held.token);
    return null;
  }

  async release(): Promise<void> {
    const token = await this.take();
    if (token !== null) await signOutQuietly(this.deps.api, token);
  }
}

/** Signs in with Google and lists; the session waits in `held` for the download. */
export class ListAccountProfilesWithGoogle {
  constructor(
    private readonly deps: AccountDeps,
    private readonly held: HeldGoogleSession,
  ) {}

  async execute(): Promise<AccountRemoteProfile[]> {
    const token = await signInWithGoogle(this.deps);
    try {
      const remote = await remoteProfiles(this.deps, token);
      await this.held.keep(token);
      return remote;
    } catch (error) {
      await signOutQuietly(this.deps.api, token);
      throw error;
    }
  }
}

/** Downloads with e-mail and password (`DownloadAccountProfile`). */
export class DownloadProfile {
  constructor(private readonly deps: AccountDeps) {}

  execute({ profileId, email, password }: AccountDownloadInput): Promise<{ profileId: string }> {
    return new DownloadAccountProfile(this.deps).execute(profileId, () =>
      this.deps.api.signIn(email, password),
    );
  }
}

/** Downloads with the held Google session, or signs in with Google again. */
export class DownloadProfileWithGoogle {
  constructor(
    private readonly deps: AccountDeps,
    private readonly held: HeldGoogleSession,
  ) {}

  execute({ profileId }: { profileId: string }): Promise<{ profileId: string }> {
    return new DownloadAccountProfile(this.deps).execute(
      profileId,
      async () => (await this.held.take()) ?? signInWithGoogle(this.deps),
    );
  }
}

/**
 * Downloads a profile of the account to this computer (BACKEND.md §7.2): the
 * same id, every synced record, and the connection, created in one
 * transaction; the session stays, encrypted, for the next syncs.
 */
class DownloadAccountProfile {
  constructor(private readonly deps: AccountDeps) {}

  async execute(profileId: string, signIn: () => Promise<string>): Promise<{ profileId: string }> {
    availableGuard(this.deps);
    const { api, store, tokens, connections, ids, clock } = this.deps;
    if (!tokens.available()) {
      throw new ValidationError('account.encryption_unavailable', 'The token cannot be protected');
    }
    if (await store.hasProfile(profileId)) {
      throw new ConflictError('account.profile_exists', 'The profile is already on this computer');
    }
    const token = await signIn();
    try {
      const me = await api.me(token);
      const listed = (await api.listProfiles(token)).find((p) => p.profileId === profileId);
      if (!listed) throw new NotFoundError('account.profile_not_found', 'Profile not found');
      const deviceId = (await connections.deviceIdFor(me.id)) ?? ids.next();
      await api.registerDevice(token, deviceId, { platform: 'desktop', name: DESKTOP_DEVICE_NAME });
      const connectedAt = await api.connectProfile(token, profileId, listed.householdId);
      const { changes, cursor } = await pullAll(api, token, profileId, 0);
      if (!changes.some((c) => c.table === 'profiles' && c.data.id === profileId)) {
        throw new NotFoundError('account.profile_not_found', 'The profile has no data yet');
      }
      const connection = {
        profileId,
        accountId: me.id,
        accountName: me.name,
        accountEmail: me.email,
        householdId: listed.householdId,
        deviceId,
        connectedAt,
      };
      await store.importProfile(connection, changes, cursor);
      await tokens.save(profileId, token);
    } catch (error) {
      await signOutQuietly(api, token);
      throw error;
    }
    await connections.finished(profileId, clock.nowIso());
    return { profileId };
  }
}
