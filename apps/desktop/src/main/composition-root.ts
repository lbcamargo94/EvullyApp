import type { AppInfo, LegalDocuments } from '@evully/contracts';
import {
  NUTRITION_QUESTIONNAIRE_VERSION,
  WORKOUT_QUESTIONNAIRE_VERSION,
  type NutritionPreferences,
  type WorkoutPreferences,
} from '@evully/domain';
import type { Kysely } from 'kysely';
import { LATEST_MIGRATION } from '../database/migrator';
import type { DatabaseSchema } from '../database/schema';
import { backupIpcHandlers } from '../modules/backup/adapters/backup-ipc-handlers';
import { FsBackupFolder, FsBackupWriter } from '../modules/backup/adapters/fs-backup';
import { FsBackupReader } from '../modules/backup/adapters/fs-backup-reader';
import { BackupSettings } from '../modules/backup/application/backup-settings';
import { CreateBackup, type BackupDeps } from '../modules/backup/application/create-backup';
import { RunAutomaticBackup } from '../modules/backup/application/run-automatic-backup';
import type { AppRestart, BackupDialogs } from '../modules/backup/ports/backup-ports';
import { cardioIpcHandlers } from '../modules/cardio/adapters/cardio-ipc-handlers';
import {
  KyselyCardioRepository,
  KyselyCardioTargetRepository,
} from '../modules/cardio/adapters/kysely-cardio-repository';
import { exportIpcHandlers } from '../modules/exports/adapters/export-ipc-handlers';
import { KyselyExportRepository } from '../modules/exports/adapters/kysely-export-repository';
import type { ExportFiles } from '../modules/exports/ports/export-ports';
import type { ExportDeps } from '../modules/exports/application/export-profile';
import { KyselyTransferRepository } from '../modules/transfer/adapters/kysely-transfer-repository';
import { transferIpcHandlers } from '../modules/transfer/adapters/transfer-ipc-handlers';
import type { TransferFiles } from '../modules/transfer/ports/transfer-ports';
import { habitIpcHandlers } from '../modules/habits/adapters/habit-ipc-handlers';
import { KyselyHabitRepository } from '../modules/habits/adapters/kysely-habit-repository';
import {
  KyselySleepRepository,
  KyselySleepTargetRepository,
} from '../modules/sleep/adapters/kysely-sleep-repository';
import { sleepIpcHandlers } from '../modules/sleep/adapters/sleep-ipc-handlers';
import { coachIpcHandlers } from '../modules/coach/adapters/coach-ipc-handlers';
import { KyselyCoachConversationRepository } from '../modules/coach/adapters/kysely-coach-conversation-repository';
import { KyselyCoachProposalRepository } from '../modules/coach/adapters/kysely-coach-proposal-repository';
import { KyselyCoachUsageRepository } from '../modules/coach/adapters/kysely-coach-usage-repository';
import { KyselyCoachWorkoutProposalRepository } from '../modules/coach/adapters/kysely-coach-workout-proposal-repository';
import type {
  AIProvider,
  CoachReportFiles,
  CoachSecretStore,
} from '../modules/coach/ports/coach-ports';
import { healthIpcHandlers } from '../modules/health/adapters/health-ipc-handlers';
import { KyselyHealthDocumentRepository } from '../modules/health/adapters/kysely-health-document-repository';
import { KyselyHealthExamRepository } from '../modules/health/adapters/kysely-health-repository';
import type { HealthDocumentFiles } from '../modules/health/ports/health-repository';
import { KyselyRecommendationRepository } from '../modules/recommendations/adapters/kysely-recommendation-repository';
import { recommendationIpcHandlers } from '../modules/recommendations/adapters/recommendation-ipc-handlers';
import { KyselyReminderRepository } from '../modules/reminders/adapters/kysely-reminder-repository';
import { reminderIpcHandlers } from '../modules/reminders/adapters/reminder-ipc-handlers';
import type { ReminderOpenBox } from '../modules/reminders/adapters/reminder-open-box';
import {
  anyRemindersOn,
  EvaluateReminders,
  type ReminderDeps,
} from '../modules/reminders/application/manage-reminders';
import type { Notifier } from '../modules/reminders/ports/reminder-ports';
import { importIpcHandlers } from '../modules/imports/adapters/import-ipc-handlers';
import { PendingImports } from '../modules/imports/application/pending-imports';
import type { ImportFiles } from '../modules/imports/ports/import-ports';
import { KyselyMeasurementRepository } from '../modules/measurements/adapters/kysely-measurement-repository';
import { measurementIpcHandlers } from '../modules/measurements/adapters/measurement-ipc-handlers';
import { KyselyFoodLogRepository } from '../modules/nutrition/adapters/kysely-food-log-repository';
import { KyselyFoodRepository } from '../modules/nutrition/adapters/kysely-food-repository';
import { KyselyMealTemplateRepository } from '../modules/nutrition/adapters/kysely-meal-template-repository';
import {
  KyselyNutritionTargetRepository,
  KyselyWaterLogRepository,
} from '../modules/nutrition/adapters/kysely-targets-water-repository';
import { nutritionIpcHandlers } from '../modules/nutrition/adapters/nutrition-ipc-handlers';
import { tacoReference } from '../modules/nutrition/adapters/reference/taco-source';
import { KyselyProfileRepository } from '../modules/profiles/adapters/kysely-profile-repository';
import { profileIpcHandlers } from '../modules/profiles/adapters/profile-ipc-handlers';
import { KyselySettingsRepository } from '../modules/settings/adapters/kysely-settings-repository';
import { settingsIpcHandlers } from '../modules/settings/adapters/settings-ipc-handlers';
import { KyselyQuestionnaireRepository } from '../modules/shared/kysely-questionnaire-repository';
import type { Clock, IdGenerator } from '../modules/shared/ports';
import { KyselyProjectRepository } from '../modules/tracking/adapters/kysely-project-repository';
import { KyselyTrackingRepository } from '../modules/tracking/adapters/kysely-tracking-repository';
import { trackingIpcHandlers } from '../modules/tracking/adapters/tracking-ipc-handlers';
import { updateIpcHandlers } from '../modules/updates/adapters/update-ipc-handlers';
import type { Updater } from '../modules/updates/ports/updater';
import {
  KyselyTagRepository,
  KyselyWeightRepository,
} from '../modules/weights/adapters/kysely-weight-repository';
import { weightIpcHandlers } from '../modules/weights/adapters/weight-ipc-handlers';
import { KyselyExerciseRepository } from '../modules/workouts/adapters/kysely-exercise-repository';
import { KyselyWorkoutPlanRepository } from '../modules/workouts/adapters/kysely-workout-plan-repository';
import { KyselyConsultQuestionRepository } from '../modules/coach/adapters/kysely-consult-question-repository';
import { KyselySessionRepository } from '../modules/workouts/adapters/kysely-session-repository';
import { workoutIpcHandlers } from '../modules/workouts/adapters/workout-ipc-handlers';
import { accountIpcHandlers } from '../modules/sync/adapters/account-ipc-handlers';
import { KyselySyncConnectionRepository } from '../modules/sync/adapters/kysely-sync-connection-repository';
import { KyselyLocalSyncStore } from '../modules/sync/adapters/kysely-local-sync-store';
import type { AccountDeps } from '../modules/sync/application/manage-account';
import { SyncProfile, syncAllProfiles } from '../modules/sync/application/sync-profile';
import type {
  AccountApi,
  GoogleSignIn,
  SessionTokenStore,
} from '../modules/sync/ports/account-ports';
import type { IpcHandlers } from '../shared/ipc-channels';

interface Dependencies {
  db: Kysely<DatabaseSchema>;
  clock: Clock;
  ids: IdGenerator;
  appInfo: () => AppInfo;
  /** LICENSE and THIRD_PARTY_NOTICES, read from the app resources. */
  legal: () => Promise<LegalDocuments>;
  /** Opens the log folder in the file manager (README §8.10). */
  openLogs: () => Promise<null>;
  backup: {
    defaultDirectory: string;
    tempDirectory: string;
    /** Where a validated restore waits for the next start (README §14.2). */
    pendingRestoreFile: string;
    dialogs: BackupDialogs;
    restart: AppRestart;
  };
  importFiles: ImportFiles;
  exportFiles: ExportFiles;
  transferFiles: TransferFiles;
  /** Dialogs and the PDF viewer for exam documents (README §24.2). */
  healthFiles: HealthDocumentFiles;
  /** Evully Coach AI (README §21.5): the key store and the provider. */
  /** `available` is false until the real-key test (README §21.5): the Coach stays hidden. */
  coach: { secrets: CoachSecretStore; provider: AIProvider; available: boolean };
  /** Saves the report for the professional as a PDF (README §21.6). */
  reportFiles: CoachReportFiles;
  updater: Updater;
  /**
   * Account and profile connection (README §29.3): the API, Google sign-in
   * and the encrypted token store; `available` only in development with
   * `EVULLY_API_URL`.
   */
  account: {
    available: boolean;
    api: AccountApi;
    google: GoogleSignIn;
    tokens: SessionTokenStore;
  };
  /** Where sync failures that are not expected (no network, expired session) are logged. */
  logError: (message: string, error: unknown) => void;
  reminders: {
    notifier: Notifier;
    opens: ReminderOpenBox;
    /** Called after the reminder settings change (the tray follows them). */
    onChange: () => void;
  };
}

/** Wires adapters into use cases (ARCHITECTURE.md §3). The only place that knows every module. */
export function buildApp({
  db,
  clock,
  ids,
  appInfo,
  legal,
  openLogs,
  backup,
  importFiles,
  exportFiles,
  transferFiles,
  healthFiles,
  coach,
  reportFiles,
  updater,
  account,
  logError,
  reminders,
}: Dependencies) {
  const profiles = new KyselyProfileRepository(db);
  const accountDeps: AccountDeps = {
    ...account,
    connections: new KyselySyncConnectionRepository(db),
    profiles,
    store: new KyselyLocalSyncStore(db, clock, ids),
    ids,
    clock,
  };
  const sync = new SyncProfile(accountDeps);
  const logSyncError = (error: unknown) => logError('sync failed', error);
  const settings = new KyselySettingsRepository(db, clock, ids);
  const projects = new KyselyProjectRepository(db);
  const tracking = new KyselyTrackingRepository(db, ids);
  const weights = new KyselyWeightRepository(db);
  const tags = new KyselyTagRepository(db);
  const measurements = new KyselyMeasurementRepository(db);
  const foods = new KyselyFoodRepository(db);
  const foodLogs = new KyselyFoodLogRepository(db);
  const mealTemplates = new KyselyMealTemplateRepository(db);
  const backupSettings = new BackupSettings(settings);
  const backupDeps: BackupDeps = {
    writer: new FsBackupWriter(db, backup.tempDirectory),
    folder: new FsBackupFolder(),
    settings: backupSettings,
    clock,
    appVersion: appInfo().version,
  };

  const exportDeps: ExportDeps = {
    repository: new KyselyExportRepository(db),
    files: exportFiles,
    clock,
    appVersion: appInfo().version,
    schemaVersion: LATEST_MIGRATION,
  };

  const reminderDeps: ReminderDeps = {
    profiles,
    reminders: new KyselyReminderRepository(db),
    weights,
    measurements,
    tracking,
    plans: new KyselyWorkoutPlanRepository(db),
    sessions: new KyselySessionRepository(db),
    foodLogs,
    targets: new KyselyNutritionTargetRepository(db),
    water: new KyselyWaterLogRepository(db),
    habits: new KyselyHabitRepository(db),
    sleep: new KyselySleepRepository(db),
    notifier: reminders.notifier,
    clock,
    ids,
  };

  const handlers: IpcHandlers = {
    'app:info': appInfo,
    'app:legal': legal,
    'app:open-logs': openLogs,
    'recovery:status': () => ({ damaged: false }),
    ...profileIpcHandlers(profiles, clock, ids, () =>
      new CreateBackup(backupDeps).execute({
        kind: 'pre-delete',
        directory: backup.defaultDirectory,
      }),
    ),
    ...settingsIpcHandlers(settings, clock),
    ...updateIpcHandlers(updater),
    ...trackingIpcHandlers({ profiles, projects, tracking, clock, ids }),
    ...weightIpcHandlers({ profiles, projects, weights, tags, clock, ids }),
    ...measurementIpcHandlers({ profiles, projects, tracking, measurements, clock, ids }),
    ...nutritionIpcHandlers({
      profiles,
      foods,
      logs: foodLogs,
      templates: mealTemplates,
      targets: new KyselyNutritionTargetRepository(db),
      water: new KyselyWaterLogRepository(db),
      questionnaires: new KyselyQuestionnaireRepository<NutritionPreferences>(
        db,
        'nutrition',
        NUTRITION_QUESTIONNAIRE_VERSION,
      ),
      reference: tacoReference,
      clock,
      ids,
    }),
    ...workoutIpcHandlers({
      profiles,
      exercises: new KyselyExerciseRepository(db),
      plans: new KyselyWorkoutPlanRepository(db),
      sessions: new KyselySessionRepository(db),
      questionnaires: new KyselyQuestionnaireRepository<WorkoutPreferences>(
        db,
        'workouts',
        WORKOUT_QUESTIONNAIRE_VERSION,
      ),
      clock,
      ids,
    }),
    ...cardioIpcHandlers({
      profiles,
      cardio: new KyselyCardioRepository(db),
      targets: new KyselyCardioTargetRepository(db),
      clock,
      ids,
    }),
    ...habitIpcHandlers({ profiles, habits: new KyselyHabitRepository(db), clock, ids }),
    ...recommendationIpcHandlers({
      profiles,
      recommendations: new KyselyRecommendationRepository(db, ids),
      settings,
      projects,
      weights,
      measurements,
      tracking,
      plans: new KyselyWorkoutPlanRepository(db),
      sessions: new KyselySessionRepository(db),
      exercises: new KyselyExerciseRepository(db),
      clock,
      ids,
    }),
    ...healthIpcHandlers({
      profiles,
      exams: new KyselyHealthExamRepository(db),
      documents: new KyselyHealthDocumentRepository(db),
      files: healthFiles,
      settings,
      clock,
      ids,
    }),
    ...sleepIpcHandlers({
      profiles,
      sleep: new KyselySleepRepository(db),
      targets: new KyselySleepTargetRepository(db),
      clock,
      ids,
    }),
    ...backupIpcHandlers({
      backup: backupDeps,
      settings: backupSettings,
      reader: new FsBackupReader(backup.tempDirectory, backup.pendingRestoreFile),
      dialogs: backup.dialogs,
      restart: backup.restart,
      ids,
      defaultDirectory: backup.defaultDirectory,
      appSchemaVersion: LATEST_MIGRATION,
    }),
    ...exportIpcHandlers(exportDeps),
    ...transferIpcHandlers({
      export: exportDeps,
      repository: new KyselyTransferRepository(db),
      files: transferFiles,
      backup: backupDeps,
      ids,
      defaultBackupDirectory: backup.defaultDirectory,
    }),
    ...reminderIpcHandlers({
      ...reminderDeps,
      opens: reminders.opens,
      onChange: reminders.onChange,
    }),
    ...importIpcHandlers({
      profiles,
      weights,
      measurements,
      tracking,
      files: importFiles,
      pending: new PendingImports(),
      clock,
      ids,
    }),
    ...coachIpcHandlers({
      available: coach.available,
      profiles,
      settings,
      secrets: coach.secrets,
      provider: coach.provider,
      usage: new KyselyCoachUsageRepository(db),
      conversations: new KyselyCoachConversationRepository(db),
      proposals: new KyselyCoachProposalRepository(db),
      targets: new KyselyNutritionTargetRepository(db),
      workoutProposals: new KyselyCoachWorkoutProposalRepository(db),
      plans: new KyselyWorkoutPlanRepository(db),
      exercises: new KyselyExerciseRepository(db),
      weights,
      projects,
      foodLogs,
      sessions: new KyselySessionRepository(db),
      consultQuestions: new KyselyConsultQuestionRepository(db),
      healthExams: new KyselyHealthExamRepository(db),
      reportFiles,
      clock,
      ids,
    }),
    ...accountIpcHandlers({ ...accountDeps, files: exportFiles }, sync, logSyncError),
  };

  // The API key and the session token live outside the database (SECURITY.md
  // §2.5, §4.3): deleting the profile for good removes them too, and ends the
  // session. The connection row goes with the profile (ON DELETE CASCADE).
  const deleteProfile = handlers['profiles:delete-permanently'];
  handlers['profiles:delete-permanently'] = async (input) => {
    const token = await account.tokens.read(input.id);
    const result = await deleteProfile(input);
    await coach.secrets.remove(input.id);
    await account.tokens.remove(input.id);
    if (token !== null) await account.api.signOut(token).catch(() => undefined);
    return result;
  };

  return {
    handlers,
    /** Run by the main process every minute (README §25). */
    reminders: {
      evaluate: () => new EvaluateReminders(reminderDeps).execute(),
      anyOn: () => anyRemindersOn(reminderDeps),
    },
    /** Run by the main process at start and every few minutes (BACKEND.md §7.3). */
    sync: {
      runAll: () => syncAllProfiles(accountDeps, sync, logSyncError),
      whenIdle: () => sync.whenIdle(),
    },
    /** Lifecycle backups run by the main process (README §6.4, §8.7.2). */
    lifecycle: {
      onClose: () => new RunAutomaticBackup(backupDeps, backup.defaultDirectory).execute(),
      beforeMigrations: () =>
        new CreateBackup(backupDeps).execute({
          kind: 'pre-migration',
          directory: backup.defaultDirectory,
        }),
    },
  };
}
