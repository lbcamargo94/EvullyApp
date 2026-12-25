import {
  SYNC_BATCH_LIMIT,
  type SyncNotice,
  type SyncPulledChange,
  type SyncPushResult,
} from '@evully/contracts';
import {
  ConflictError,
  LEGAL_VERSION,
  parseLocalDate,
  resolveSyncChange,
  SYNC_HISTORY_TABLES,
  ValidationError,
  type CoachReport,
} from '@evully/domain';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/database/connection';
import { migrateToLatest } from '../src/database/migrator';
import { buildApp } from '../src/main/composition-root';
import type { AppRestart, BackupDialogs } from '../src/modules/backup/ports/backup-ports';
import type { ExportFiles } from '../src/modules/exports/ports/export-ports';
import type { TransferFiles } from '../src/modules/transfer/ports/transfer-ports';
import type {
  AIProvider,
  CoachChatRequest,
  CoachChatResult,
  CoachConnectionCheck,
  CoachReportFiles,
  CoachSecretStore,
} from '../src/modules/coach/ports/coach-ports';
import type { HealthDocumentFiles } from '../src/modules/health/ports/health-repository';
import type { ImportFiles } from '../src/modules/imports/ports/import-ports';
import type { Updater } from '../src/modules/updates/ports/updater';
import type {
  AccountApi,
  GoogleSignIn,
  SessionTokenStore,
} from '../src/modules/sync/ports/account-ports';
import { ReminderOpenBox } from '../src/modules/reminders/adapters/reminder-open-box';
import type { ReminderNotice } from '../src/modules/reminders/ports/reminder-ports';
import type { Clock, IdGenerator } from '../src/modules/shared/ports';

export const fixedClock = (
  iso = '2026-10-07T10:00:00.000Z',
  today = '2026-10-07',
  time = '07:00',
): Clock => ({
  nowIso: () => iso,
  today: () => parseLocalDate(today),
  localTime: () => time,
  // Tests run as if the user were in UTC.
  localToIso: (date, t) => `${date}T${t}:00.000Z`,
  isoToLocal: (iso) => ({ date: parseLocalDate(iso.slice(0, 10)), time: iso.slice(11, 16) }),
});

/** Deterministic UUID v7-shaped ids: …-7000-8000-000000000001, …0002, … */
/** `device` tells two test computers apart, so their ids never collide. */
export const sequentialIds = (device = 0): IdGenerator => {
  let n = 0;
  const middle = String(device).padStart(4, '0');
  return {
    next: () => `01900000-${middle}-7000-8000-${String(++n).padStart(12, '0')}`,
  };
};

/** Dialogs that are always cancelled. */
export const noDialogs: BackupDialogs = {
  chooseSavePath: async () => null,
  chooseDirectory: async () => null,
  chooseBackupFile: async () => null,
};

/** Import dialogs that are always cancelled. */
export const noImportFiles: ImportFiles = {
  chooseCsv: async () => null,
  saveText: async () => false,
};

/** Export save dialogs that are always cancelled. */
export const noExportFiles: ExportFiles = {
  saveJson: async () => null,
  saveZip: async () => null,
};

/** Transfer dialogs that are always cancelled. */
export const noTransferFiles: TransferFiles = {
  save: async () => null,
  open: async () => null,
};

/** Exam PDF dialogs that are always cancelled; nothing is opened. */
export const noHealthFiles: HealthDocumentFiles = {
  choosePdf: async () => null,
  saveCopy: async () => false,
  open: async () => undefined,
};

/**
 * Coach key store in memory and a provider that answers `check` without any
 * network; `calls` counts the provider calls and `keys` shows what was saved.
 */
export function memoryCoach(
  check: CoachConnectionCheck = { ok: false, error: 'network' },
  available = true,
) {
  const keys = new Map<string, string>();
  const state = {
    check,
    calls: 0,
    keys,
    answer: {
      ok: true,
      text: 'Resposta de teste.',
      inputTokens: 120,
      outputTokens: 30,
    } as CoachChatResult,
    chats: [] as CoachChatRequest[],
    /** Reports "saved" as PDFs, with the file name chosen. */
    reports: [] as { fileName: string; report: CoachReport }[],
  };
  const secrets: CoachSecretStore = {
    available: () => available,
    has: async (id) => keys.has(id),
    save: async (id, key) => void keys.set(id, key),
    read: async (id) => keys.get(id) ?? null,
    remove: async (id) => void keys.delete(id),
  };
  const provider: AIProvider = {
    id: 'openai',
    checkKey: async () => {
      state.calls += 1;
      return state.check;
    },
    chat: async (request) => {
      state.chats.push(request);
      return state.answer;
    },
  };
  const reportFiles: CoachReportFiles = {
    savePdf: async (fileName, report) => {
      state.reports.push({ fileName, report });
      return fileName;
    },
  };
  return { state, secrets, provider, reportFiles };
}

interface ServerRecord {
  profileId: string;
  change: SyncPulledChange;
  deleted: boolean;
}

/**
 * The Evully API in memory: one account per e-mail, sessions as tokens.
 * `fail` makes the next call of that method throw; `calls` records method
 * names (never passwords). Sync follows the API (BACKEND.md §7.3) with the
 * same domain conflict policy, so two test computers can share it.
 */
export function memoryAccount(available = true) {
  const tokens = new Map<string, string>();
  const state = {
    calls: [] as string[],
    sessions: new Set<string>(),
    devices: new Map<string, string>(),
    profiles: new Map<string, string>(),
    password: 'correct horse battery',
    accounts: new Map([
      ['ana@example.com', { id: '0190a000-0000-7000-8000-00000000a001', name: 'Ana Souza' }],
      ['bia@example.com', { id: '0190a000-0000-7000-8000-00000000b001', name: 'Bia Lima' }],
    ]),
    fail: new Map<keyof AccountApi, Error>(),
    encryption: true,
    nextToken: 1,
    records: new Map<string, ServerRecord>(),
    version: 0,
    receipts: new Map<string, SyncPushResult>(),
    conflicts: [] as SyncNotice[],
    pageSize: SYNC_BATCH_LIMIT,
    /** The Google account the browser signs in as; null makes it fail with `googleFailure`. */
    googleEmail: 'ana@example.com' as string | null,
    googleFailure: 'account.google_cancelled',
    googleClient: true,
    googleRounds: 0,
    /** Account id → due date of its deletion (BACKEND.md §6). */
    deletions: new Map<string, string>(),
    /** The code the deletion e-mail carries. */
    deletionCode: '123456',
    /** Account id → terms version accepted; both accounts start with the one in force. */
    consents: new Map<string, string>([
      ['0190a000-0000-7000-8000-00000000a001', LEGAL_VERSION],
      ['0190a000-0000-7000-8000-00000000b001', LEGAL_VERSION],
    ]),
  };
  const call = (name: keyof AccountApi) => {
    state.calls.push(name);
    const error = state.fail.get(name);
    if (error) {
      state.fail.delete(name);
      throw error;
    }
  };
  const accountOf = (token: string) => {
    const email = token.split('|')[0] ?? '';
    const account = state.accounts.get(email);
    if (!state.sessions.has(token) || !account) {
      throw new ValidationError('account.session_expired', 'Session expired');
    }
    return { email, ...account };
  };
  const household = (accountId: string) => `${accountId.slice(0, -4)}h001`;
  const ownProfile = (token: string, profileId: string) => {
    if (state.deletions.has(accountOf(token).id)) {
      throw new ConflictError('account.deletion_pending', 'Waiting for deletion');
    }
    if (state.consents.get(accountOf(token).id) !== LEGAL_VERSION) {
      throw new ConflictError('account.consent_pending', 'Terms not accepted');
    }
    if (state.profiles.get(profileId) !== accountOf(token).id) {
      throw new ValidationError('account.profile_not_found', 'Profile not found');
    }
  };
  const api: AccountApi = {
    signUp: async () => call('signUp'),
    sendVerificationCode: async () => call('sendVerificationCode'),
    verifyEmail: async () => call('verifyEmail'),
    requestPasswordReset: async () => call('requestPasswordReset'),
    resetPassword: async () => call('resetPassword'),
    signIn: async (email, password) => {
      call('signIn');
      if (!state.accounts.has(email) || password !== state.password) {
        throw new Error('invalid credentials');
      }
      const token = `${email}|${state.nextToken++}`;
      state.sessions.add(token);
      return token;
    },
    signInWithGoogle: async (idToken, nonce) => {
      call('signInWithGoogle');
      const email = idToken.replace(/^google:/, '');
      if (nonce !== 'google-nonce' || !state.accounts.has(email)) {
        throw new ValidationError('account.signup_not_allowed', 'Not invited');
      }
      const token = `${email}|${state.nextToken++}`;
      state.sessions.add(token);
      return token;
    },
    me: async (token) => {
      call('me');
      const account = accountOf(token);
      return {
        id: account.id,
        name: account.name,
        email: account.email,
        emailVerified: true,
        households: [{ id: household(account.id), name: 'Casa', role: 'owner' }],
        deletionDueAt: state.deletions.get(account.id) ?? null,
        consentPending: state.consents.get(account.id) !== LEGAL_VERSION,
      };
    },
    registerDevice: async (token, deviceId) => {
      call('registerDevice');
      state.devices.set(deviceId, accountOf(token).id);
    },
    connectProfile: async (token, profileId) => {
      call('connectProfile');
      const owner = accountOf(token).id;
      if ((state.profiles.get(profileId) ?? owner) !== owner) throw new Error('profile taken');
      state.profiles.set(profileId, owner);
      return '2026-10-07T10:00:05.000Z';
    },
    signOut: async (token) => {
      call('signOut');
      state.sessions.delete(token);
    },
    listProfiles: async (token) => {
      call('listProfiles');
      const owner = accountOf(token).id;
      return [...state.profiles]
        .filter(([, profileOwner]) => profileOwner === owner)
        .map(([profileId]) => {
          const record = state.records.get(`profiles:${profileId}`);
          const name =
            record && !record.deleted && record.change.table === 'profiles'
              ? record.change.data.name
              : null;
          return {
            profileId,
            householdId: household(owner),
            connectedAt: '2026-10-07T10:00:05.000Z',
            name,
          };
        });
    },
    push: async (token, input, key) => {
      call('push');
      ownProfile(token, input.profileId);
      const receipt = state.receipts.get(`${input.deviceId}:${key}`);
      if (receipt) return receipt;
      const result: SyncPushResult = { results: [], conflicts: 0 };
      for (const change of input.changes) {
        const { table } = change;
        const id = change.data.id;
        const current = state.records.get(`${table}:${id}`);
        const deleted = 'deletedAt' in change.data && change.data.deletedAt !== null;
        const decision = resolveSyncChange(
          current
            ? { serverVersion: current.change.serverVersion, deleted: current.deleted }
            : null,
          { baseVersion: change.baseVersion, deleted },
          SYNC_HISTORY_TABLES.includes(table),
        );
        if (decision.conflict) {
          result.conflicts += 1;
          state.conflicts.push({
            id: `0190f000-0000-7000-8000-${String(state.conflicts.length + 1).padStart(12, '0')}`,
            table,
            recordId: id,
            kind: decision.conflict,
            serverVersion: ++state.version,
            occurredAt: '2026-10-07T12:00:00.000Z',
          });
        }
        if (!decision.apply && current) {
          const { serverVersion } = current.change;
          result.results.push({
            table,
            id,
            serverVersion,
            status: 'rejected',
            current: current.change,
          });
          continue;
        }
        const serverVersion = ++state.version;
        const stored = structuredClone({ table, serverVersion, data: change.data });
        state.records.set(`${table}:${id}`, {
          profileId: input.profileId,
          change: stored as SyncPulledChange,
          deleted,
        });
        result.results.push({ table, id, serverVersion, status: 'applied', current: null });
      }
      state.receipts.set(`${input.deviceId}:${key}`, result);
      return structuredClone(result);
    },
    pull: async (token, profileId, cursor) => {
      call('pull');
      ownProfile(token, profileId);
      const owned = new Set(
        [...state.records.values()].filter((r) => r.profileId === profileId).map((r) => r.change),
      );
      const conflictsOf = state.conflicts.filter((c) =>
        [...owned].some((change) => change.table === c.table && change.data.id === c.recordId),
      );
      const after = [
        ...[...owned].map((change) => ({ version: change.serverVersion, change })),
        ...conflictsOf.map((notice) => ({ version: notice.serverVersion, notice })),
      ]
        .filter((item) => item.version > cursor)
        .sort((a, b) => a.version - b.version);
      const page = structuredClone(after.slice(0, state.pageSize));
      return {
        changes: page.flatMap((item) => ('change' in item ? [item.change] : [])),
        notices: page.flatMap((item) => ('notice' in item ? [item.notice] : [])),
        nextCursor: page.at(-1)?.version ?? cursor,
        hasMore: after.length > state.pageSize,
      };
    },
    exportAccount: async (token) => {
      call('exportAccount');
      const account = accountOf(token);
      return {
        format: 'evully-account-export',
        version: 1,
        exportedAt: '2026-10-07T10:00:00.000Z',
        account: {
          id: account.id,
          name: account.name,
          email: account.email,
          createdAt: '2026-10-01T10:00:00.000Z',
          deletionDueAt: state.deletions.get(account.id) ?? null,
        },
        households: [{ id: household(account.id), name: 'Casa', role: 'owner' }],
        consents: [],
        profiles: [...state.profiles.entries()]
          .filter(([, owner]) => owner === account.id)
          .map(([profileId]) => ({
            profileId,
            householdId: household(account.id),
            connectedAt: '2026-10-07T10:00:05.000Z',
            records: [...state.records.values()]
              .filter((record) => record.profileId === profileId)
              .map((record) => structuredClone(record.change)),
            notices: [],
          })),
      };
    },
    sendDeletionCode: async (token) => {
      call('sendDeletionCode');
      if (state.deletions.has(accountOf(token).id)) {
        throw new ConflictError('account.deletion_pending', 'Waiting for deletion');
      }
    },
    confirmDeletion: async (token, code) => {
      call('confirmDeletion');
      const account = accountOf(token);
      if (code !== state.deletionCode) {
        throw new ValidationError('account.deletion_code_invalid', 'Invalid code');
      }
      const dueAt = '2026-11-06T10:00:00.000Z';
      state.deletions.set(account.id, dueAt);
      for (const session of [...state.sessions]) {
        if (session.startsWith(`${account.email}|`)) state.sessions.delete(session);
      }
      return dueAt;
    },
    cancelDeletion: async (token) => {
      call('cancelDeletion');
      if (!state.deletions.delete(accountOf(token).id)) {
        throw new ValidationError('account.deletion_not_found', 'No deletion');
      }
    },
    acceptConsent: async (token, version) => {
      call('acceptConsent');
      if (version !== LEGAL_VERSION) {
        throw new ValidationError('account.consent_outdated', 'Outdated terms');
      }
      state.consents.set(accountOf(token).id, version);
    },
  };
  const store: SessionTokenStore = {
    available: () => state.encryption,
    read: async (id) => tokens.get(id) ?? null,
    save: async (id, token) => void tokens.set(id, token),
    remove: async (id) => void tokens.delete(id),
  };
  const google: GoogleSignIn = {
    available: () => state.googleClient,
    signIn: async () => {
      state.googleRounds += 1;
      if (state.googleEmail === null) {
        throw new ValidationError(state.googleFailure, 'Google sign-in did not finish');
      }
      return { idToken: `google:${state.googleEmail}`, nonce: 'google-nonce' };
    },
  };
  return { available, api, google, tokens: store, saved: tokens, state };
}

/** Reminders that are never shown (seed). */
export const noReminders = () => ({
  notifier: { show: () => undefined },
  opens: new ReminderOpenBox(),
  onChange: () => undefined,
});

/** Updates are disabled in tests. */
export const noUpdates: Updater = {
  status: () => ({
    state: 'disabled',
    currentVersion: '0.0.0-test',
    availableVersion: null,
    progress: null,
    checkedAt: null,
    error: null,
  }),
  check: async () => noUpdates.status(),
  install: async () => null,
};

/** Migrated database in a temp folder plus the app's handlers wired to it. */
export async function createTestApp(
  clock: Clock = fixedClock(),
  dialogs: BackupDialogs = noDialogs,
  importFiles: ImportFiles = noImportFiles,
  restart: AppRestart = { restart: () => undefined },
  exportFiles: ExportFiles = noExportFiles,
  transferFiles: TransferFiles = noTransferFiles,
  healthFiles: HealthDocumentFiles = noHealthFiles,
  coach: Pick<ReturnType<typeof memoryCoach>, 'secrets' | 'provider'> & {
    available?: boolean;
    reportFiles?: CoachReportFiles;
  } = memoryCoach(),
  account: Pick<
    ReturnType<typeof memoryAccount>,
    'available' | 'api' | 'google' | 'tokens'
  > = memoryAccount(),
  ids: IdGenerator = sequentialIds(),
) {
  const dir = mkdtempSync(join(tmpdir(), 'evully-test-'));
  const db = openDatabase(join(dir, 'evully.db'));
  await migrateToLatest(db);
  const notices: ReminderNotice[] = [];
  const { handlers, lifecycle, reminders, sync } = buildApp({
    db,
    clock,
    ids,
    appInfo: () => ({ version: '0.0.0-test', environment: 'development' }),
    legal: () => Promise.resolve({ license: 'LICENSE', thirdPartyNotices: 'NOTICES' }),
    openLogs: () => Promise.resolve(null),
    backup: {
      defaultDirectory: join(dir, 'backups'),
      tempDirectory: join(dir, 'tmp'),
      pendingRestoreFile: join(dir, 'restore-pending.db'),
      dialogs,
      restart,
    },
    importFiles,
    exportFiles,
    transferFiles,
    healthFiles,
    coach: { available: true, ...coach },
    reportFiles: coach.reportFiles ?? memoryCoach().reportFiles,
    updater: noUpdates,
    account,
    logError: (_message, error) => {
      throw error;
    },
    reminders: {
      notifier: { show: (notice) => notices.push(notice) },
      opens: new ReminderOpenBox(),
      onChange: () => undefined,
    },
  });
  const dispose = async () => {
    await sync.whenIdle();
    await db.destroy();
    rmSync(dir, { recursive: true, force: true });
  };
  return { db, dir, handlers, lifecycle, reminders, sync, notices, ids, dispose };
}

/** Narrows an optional test value, failing the test with a clear message when it is missing. */
export function must<T>(value: T | null | undefined, what = 'value'): T {
  if (value === null || value === undefined) throw new Error(`Expected ${what} to exist`);
  return value;
}
