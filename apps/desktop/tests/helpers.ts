import { parseLocalDate, type CoachReport } from '@evully/domain';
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
import type { AccountApi, SessionTokenStore } from '../src/modules/sync/ports/account-ports';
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
export const sequentialIds = (): IdGenerator => {
  let n = 0;
  return {
    next: () => `01900000-0000-7000-8000-${String(++n).padStart(12, '0')}`,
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

/**
 * The Evully API in memory: one account per e-mail, sessions as tokens.
 * `fail` makes the next call of that method throw; `calls` records method
 * names (never passwords).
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
    if (!state.sessions.has(token) || !account) throw new Error('session expired');
    return { email, ...account };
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
    me: async (token) => {
      call('me');
      const account = accountOf(token);
      return {
        id: account.id,
        name: account.name,
        email: account.email,
        emailVerified: true,
        households: [{ id: `${account.id.slice(0, -4)}h001`, name: 'Casa', role: 'owner' }],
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
  };
  const store: SessionTokenStore = {
    available: () => state.encryption,
    read: async (id) => tokens.get(id) ?? null,
    save: async (id, token) => void tokens.set(id, token),
    remove: async (id) => void tokens.delete(id),
  };
  return { available, api, tokens: store, saved: tokens, state };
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
  account: Pick<ReturnType<typeof memoryAccount>, 'available' | 'api' | 'tokens'> = memoryAccount(),
) {
  const dir = mkdtempSync(join(tmpdir(), 'evully-test-'));
  const db = openDatabase(join(dir, 'evully.db'));
  await migrateToLatest(db);
  const ids = sequentialIds();
  const notices: ReminderNotice[] = [];
  const { handlers, lifecycle, reminders } = buildApp({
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
    reminders: {
      notifier: { show: (notice) => notices.push(notice) },
      opens: new ReminderOpenBox(),
      onChange: () => undefined,
    },
  });
  const dispose = async () => {
    await db.destroy();
    rmSync(dir, { recursive: true, force: true });
  };
  return { db, dir, handlers, lifecycle, reminders, notices, ids, dispose };
}

/** Narrows an optional test value, failing the test with a clear message when it is missing. */
export function must<T>(value: T | null | undefined, what = 'value'): T {
  if (value === null || value === undefined) throw new Error(`Expected ${what} to exist`);
  return value;
}
