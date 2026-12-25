import type {
  AccountConnectInput,
  AccountDeleteInput,
  AccountDeletion,
  AccountDeletionState,
  AccountDismissNoticeInput,
  AccountDownloadInput,
  AccountRemoteProfile,
  AccountSignInInput,
  AccountResetPasswordInput,
  AccountSignUpInput,
  AccountStatus,
  AccountSyncNotice,
  AccountVerifyInput,
  AcceptTrackingInput,
  SetProjectRateBandInput,
  DecideRecommendationInput,
  RecommendationList,
  RecommendationSettings,
  AppInfo,
  RecoveryStatus,
  ArchivedProfile,
  AppSettings,
  ApplyMealTemplateInput,
  BackupResult,
  BackupStatus,
  PrepareRestoreInput,
  ExportFormat,
  ExportResult,
  TransferImportResult,
  TransferPreview,
  RestorableBackups,
  RestorePreview,
  CardioInput,
  CardioOverview,
  CardioTargetDto,
  CardioTargetInput,
  CardioSessionDto,
  CopyMealInput,
  CreateTagInput,
  ExerciseDto,
  ExerciseHistoryDto,
  ExerciseInput,
  FoodDto,
  HabitDay,
  HabitHistory,
  HabitDto,
  HabitInput,
  FoodInput,
  FoodLogInput,
  DeleteProfileInput,
  ImportKind,
  ImportPreview,
  ImportResult,
  LegalDocuments,
  MeasurementInput,
  MeasurementSession,
  MeasurementSummary,
  MealTemplateDto,
  MeasurementTypeDto,
  NutritionDay,
  NutritionHistory,
  PlanTemplateCode,
  PrescriptionDto,
  NutritionPreferencesDto,
  ReferenceDatasetDto,
  NutritionPreferencesInput,
  NutritionTargetDto,
  NutritionTargetInput,
  ProfileDto,
  ProfileInput,
  ProfileSummary,
  ProjectCreateInput,
  ProjectDto,
  ProjectUpdateInput,
  RenameTagInput,
  SetValuesDto,
  SaveMealTemplateInput,
  SetMealConsumedInput,
  Tag,
  TrackingState,
  UpdateAppSettingsInput,
  UpdateCardioInput,
  UpdateHabitInput,
  UpdateExerciseInput,
  UpdateFoodInput,
  UseReferenceFoodResult,
  UpdateMeasurementInput,
  UpdateProfileInput,
  UpdateWeightInput,
  WaterLogInput,
  WorkoutPlanDto,
  WorkoutPreferencesDto,
  WorkoutPreferencesInput,
  WorkoutSessionDto,
  WorkoutStats,
  WeightDisplay,
  WeightEntry,
  WeightInput,
  WeightSummary,
  SleepInput,
  SleepLogDto,
  SleepTargetDto,
  SleepTargetInput,
  HealthDocumentDto,
  HealthExamDto,
  HealthExamInput,
  HealthSettings,
  CoachConnection,
  CoachConversation,
  CoachConversationSummary,
  CoachSendResult,
  SendCoachMessageInput,
  RequestCoachCheckInInput,
  AskCoachQuestionInput,
  ConsultQuestion,
  ExportCoachReportInput,
  ExportCoachReportResult,
  RequestCoachSummaryInput,
  RequestCoachProposalInput,
  DecideCoachProposalInput,
  CoachProposal,
  RequestCoachWorkoutProposalInput,
  DecideCoachWorkoutProposalInput,
  CoachWorkoutProposal,
  CoachSettings,
  CoachUsage,
  UpdateHealthExamInput,
  UpdateSleepInput,
  UpdateStatus,
  ReminderOpen,
  ReminderSettings,
} from '@evully/contracts';

/**
 * Data port for the screens (FRONTEND.md §3.2). Each platform provides an
 * implementation: IPC on desktop, HTTP on web, local SQLite + sync on mobile.
 * Failures reject with an error carrying a stable `code`.
 */
export interface EvullyClient {
  app: {
    info(): Promise<AppInfo>;
    legal(): Promise<LegalDocuments>;
    /** Opens the log folder (desktop only). */
    openLogs?(): Promise<null>;
  };
  /** Desktop only: whether the app started in recovery mode (README §14.2.1). */
  recovery?: {
    status(): Promise<RecoveryStatus>;
  };
  profiles: {
    list(): Promise<ProfileSummary[]>;
    get(id: string): Promise<ProfileDto>;
    create(input: ProfileInput): Promise<ProfileDto>;
    update(input: UpdateProfileInput): Promise<ProfileDto>;
    listArchived(): Promise<ArchivedProfile[]>;
    archive(id: string): Promise<null>;
    restore(id: string): Promise<ProfileSummary>;
    deletePermanently(input: DeleteProfileInput): Promise<null>;
  };
  updates: {
    status(): Promise<UpdateStatus>;
    check(): Promise<UpdateStatus>;
    install(): Promise<null>;
  };
  settings: {
    get(): Promise<AppSettings>;
    update(input: UpdateAppSettingsInput): Promise<AppSettings>;
    acceptHealthNotice(): Promise<AppSettings>;
  };
  tracking: {
    getState(profileId: string): Promise<TrackingState>;
    accept(input: AcceptTrackingInput): Promise<TrackingState>;
    skip(profileId: string): Promise<TrackingState>;
    catalog(): Promise<MeasurementTypeDto[]>;
    setWeightDisplay(profileId: string, weightDisplay: WeightDisplay): Promise<TrackingState>;
    setMeasurements(profileId: string, measurementTypeIds: string[]): Promise<TrackingState>;
  };
  projects: {
    getActive(profileId: string): Promise<ProjectDto | null>;
    list(profileId: string): Promise<ProjectDto[]>;
    create(input: ProjectCreateInput): Promise<ProjectDto>;
    update(input: ProjectUpdateInput): Promise<ProjectDto>;
    complete(profileId: string, id: string): Promise<ProjectDto>;
    setRateBand(input: SetProjectRateBandInput): Promise<ProjectDto>;
  };
  weights: {
    list(profileId: string): Promise<WeightEntry[]>;
    summary(profileId: string): Promise<WeightSummary>;
    register(input: WeightInput): Promise<WeightEntry>;
    update(input: UpdateWeightInput): Promise<WeightEntry>;
    remove(profileId: string, id: string): Promise<null>;
  };
  measurements: {
    list(profileId: string): Promise<MeasurementSession[]>;
    summary(profileId: string): Promise<MeasurementSummary>;
    register(input: MeasurementInput): Promise<MeasurementSession>;
    update(input: UpdateMeasurementInput): Promise<MeasurementSession>;
    remove(profileId: string, id: string): Promise<null>;
  };
  tags: {
    list(profileId: string): Promise<Tag[]>;
    create(input: CreateTagInput): Promise<Tag>;
    rename(input: RenameTagInput): Promise<Tag>;
    remove(profileId: string, id: string): Promise<null>;
  };
  /** CSV import; absent on platforms without local files. */
  foods: {
    list(): Promise<FoodDto[]>;
    create(input: FoodInput): Promise<FoodDto>;
    update(input: UpdateFoodInput): Promise<FoodDto>;
    remove(id: string): Promise<null>;
    /** "Usar este alimento" (README §9.10). */
    useReference(code: string): Promise<UseReferenceFoodResult>;
  };
  nutrition: {
    day(profileId: string, date: string): Promise<NutritionDay>;
    history(profileId: string): Promise<NutritionHistory>;
    add(input: FoodLogInput): Promise<NutritionDay>;
    updateQuantity(profileId: string, id: string, quantity: number): Promise<NutritionDay>;
    setConsumed(profileId: string, id: string, consumed: boolean): Promise<NutritionDay>;
    setMealConsumed(input: SetMealConsumedInput): Promise<NutritionDay>;
    remove(profileId: string, id: string): Promise<NutritionDay>;
    copyMeal(input: CopyMealInput): Promise<NutritionDay>;
  };
  nutritionPreferences: {
    get(profileId: string): Promise<NutritionPreferencesDto>;
    answer(input: NutritionPreferencesInput): Promise<NutritionPreferencesDto>;
    skip(profileId: string): Promise<NutritionPreferencesDto>;
  };
  /** Read-only food composition table (README §9.10). */
  nutritionReference: {
    dataset(): Promise<ReferenceDatasetDto>;
  };
  nutritionTargets: {
    current(profileId: string): Promise<NutritionTargetDto | null>;
    set(input: NutritionTargetInput): Promise<NutritionTargetDto>;
  };
  water: {
    add(input: WaterLogInput): Promise<NutritionDay>;
    remove(profileId: string, id: string): Promise<NutritionDay>;
  };
  exercises: {
    list(profileId: string): Promise<ExerciseDto[]>;
    create(input: ExerciseInput): Promise<ExerciseDto>;
    update(input: UpdateExerciseInput): Promise<ExerciseDto>;
    deactivate(profileId: string, id: string): Promise<null>;
    history(profileId: string, exerciseId: string): Promise<ExerciseHistoryDto>;
    setIncrement(
      profileId: string,
      exerciseId: string,
      loadIncrementKg: number | null,
    ): Promise<ExerciseHistoryDto>;
  };
  workoutPlans: {
    list(profileId: string): Promise<WorkoutPlanDto[]>;
    create(profileId: string, name: string): Promise<WorkoutPlanDto>;
    update(
      profileId: string,
      id: string,
      values: { name: string; status: 'active' | 'archived' },
    ): Promise<WorkoutPlanDto>;
    importTemplate(profileId: string, template: PlanTemplateCode): Promise<WorkoutPlanDto>;
    addDay(
      profileId: string,
      planId: string,
      day: { name: string; weekday: number | null },
    ): Promise<WorkoutPlanDto>;
    updateDay(
      profileId: string,
      id: string,
      day: { name: string; weekday: number | null },
    ): Promise<WorkoutPlanDto>;
    removeDay(profileId: string, id: string): Promise<WorkoutPlanDto>;
    moveDay(profileId: string, id: string, direction: 'up' | 'down'): Promise<WorkoutPlanDto>;
    addExercise(
      profileId: string,
      dayId: string,
      exerciseId: string,
      prescription: PrescriptionDto,
    ): Promise<WorkoutPlanDto>;
    updateExercise(
      profileId: string,
      id: string,
      prescription: PrescriptionDto,
    ): Promise<WorkoutPlanDto>;
    removeExercise(profileId: string, id: string): Promise<WorkoutPlanDto>;
    moveExercise(profileId: string, id: string, direction: 'up' | 'down'): Promise<WorkoutPlanDto>;
  };
  workoutPreferences: {
    get(profileId: string): Promise<WorkoutPreferencesDto>;
    answer(input: WorkoutPreferencesInput): Promise<WorkoutPreferencesDto>;
    skip(profileId: string): Promise<WorkoutPreferencesDto>;
  };
  workoutSessions: {
    stats(profileId: string): Promise<WorkoutStats>;
    open(profileId: string): Promise<WorkoutSessionDto | null>;
    start(profileId: string, workoutDayId: string | null): Promise<WorkoutSessionDto>;
    finish(profileId: string, id: string, notes: string | null): Promise<null>;
    discard(profileId: string, id: string): Promise<null>;
    updateSet(profileId: string, id: string, values: SetValuesDto): Promise<WorkoutSessionDto>;
    addSet(profileId: string, performanceId: string): Promise<WorkoutSessionDto>;
    removeSet(profileId: string, id: string): Promise<WorkoutSessionDto>;
    addExercise(
      profileId: string,
      sessionId: string,
      exerciseId: string,
    ): Promise<WorkoutSessionDto>;
    replaceExercise(profileId: string, id: string, exerciseId: string): Promise<WorkoutSessionDto>;
    removeExercise(profileId: string, id: string): Promise<WorkoutSessionDto>;
  };
  cardio: {
    overview(profileId: string): Promise<CardioOverview>;
    register(input: CardioInput): Promise<CardioSessionDto>;
    update(input: UpdateCardioInput): Promise<CardioSessionDto>;
    remove(profileId: string, id: string): Promise<null>;
    setTarget(input: CardioTargetInput): Promise<CardioTargetDto | null>;
  };
  habits: {
    list(profileId: string): Promise<HabitDto[]>;
    create(input: HabitInput): Promise<HabitDto>;
    update(input: UpdateHabitInput): Promise<HabitDto>;
    deactivate(profileId: string, id: string): Promise<null>;
    move(profileId: string, id: string, direction: 'up' | 'down'): Promise<HabitDto[]>;
    addExamples(profileId: string): Promise<HabitDto[]>;
    day(profileId: string, date: string): Promise<HabitDay>;
    history(profileId: string, habitId: string): Promise<HabitHistory>;
    log(profileId: string, habitId: string, date: string, value: number | null): Promise<HabitDay>;
  };
  reminders: {
    settings(profileId: string): Promise<ReminderSettings>;
    setSettings(profileId: string, settings: ReminderSettings): Promise<ReminderSettings>;
    /** The screen a clicked notification asked for, once; null otherwise. */
    takeOpen(): Promise<ReminderOpen>;
  };
  recommendations: {
    list(profileId: string): Promise<RecommendationList>;
    decide(input: DecideRecommendationInput): Promise<RecommendationList>;
    /** Accepts a tracking suggestion; it changes which measurements are tracked. */
    accept(profileId: string, id: string): Promise<RecommendationList>;
    settings(profileId: string): Promise<RecommendationSettings>;
    setSettings(
      profileId: string,
      settings: RecommendationSettings,
    ): Promise<RecommendationSettings>;
  };
  sleep: {
    list(profileId: string): Promise<SleepLogDto[]>;
    register(input: SleepInput): Promise<SleepLogDto>;
    update(input: UpdateSleepInput): Promise<SleepLogDto>;
    remove(profileId: string, id: string): Promise<null>;
    target(profileId: string): Promise<SleepTargetDto | null>;
    setTarget(input: SleepTargetInput): Promise<SleepTargetDto | null>;
  };
  /** Evully Health (README §24): exams typed by hand, hidden until the profile turns it on. */
  health: {
    settings(profileId: string): Promise<HealthSettings>;
    setEnabled(profileId: string, enabled: boolean): Promise<HealthSettings>;
    list(profileId: string): Promise<HealthExamDto[]>;
    register(input: HealthExamInput): Promise<HealthExamDto>;
    update(input: UpdateHealthExamInput): Promise<HealthExamDto>;
    remove(profileId: string, id: string): Promise<null>;
    /** The laboratory PDF (README §24.2); null when the dialog is cancelled. */
    attachDocument(profileId: string, examId: string): Promise<HealthDocumentDto | null>;
    openDocument(profileId: string, id: string): Promise<null>;
    /** False when the save dialog is cancelled. */
    saveDocument(profileId: string, id: string): Promise<boolean>;
    removeDocument(profileId: string, id: string): Promise<null>;
  };
  /** Evully Coach AI (README §21.5): experimental, off by default; the key never comes back. */
  coach: {
    settings(profileId: string): Promise<CoachSettings>;
    setEnabled(profileId: string, enabled: boolean): Promise<CoachSettings>;
    saveKey(profileId: string, apiKey: string): Promise<CoachSettings>;
    removeKey(profileId: string): Promise<CoachSettings>;
    setModel(profileId: string, model: string): Promise<CoachSettings>;
    testConnection(profileId: string): Promise<CoachConnection>;
    usage(profileId: string): Promise<CoachUsage>;
    send(input: SendCoachMessageInput): Promise<CoachSendResult>;
    /** Weekly or monthly summary, only on request (README §21.5). */
    summary(input: RequestCoachSummaryInput): Promise<CoachSendResult>;
    /** The local weekly check-in (README §21.6): no AI, no network. */
    checkIn(input: RequestCoachCheckInInput): Promise<CoachSendResult>;
    /** A ready-made question of the local Coach (README §21.6): no AI, no network. */
    askLocal(input: AskCoachQuestionInput): Promise<CoachSendResult>;
    /** The report for the professional as a PDF made on the computer (README §21.6). */
    exportReport(input: ExportCoachReportInput): Promise<ExportCoachReportResult>;
    consultQuestions(profileId: string): Promise<ConsultQuestion[]>;
    addConsultQuestion(profileId: string, text: string): Promise<ConsultQuestion[]>;
    removeConsultQuestion(profileId: string, id: string): Promise<ConsultQuestion[]>;
    /** A nutrition target proposal; nothing changes until the person decides (README §21.2). */
    proposeTarget(input: RequestCoachProposalInput): Promise<CoachSendResult>;
    /** Target and workout proposals by versioned rules (README §21.6): no AI, no network. */
    proposeLocalTarget(input: RequestCoachProposalInput): Promise<CoachSendResult>;
    proposeLocalWorkout(input: RequestCoachWorkoutProposalInput): Promise<CoachSendResult>;
    proposals(profileId: string, conversationId: string): Promise<CoachProposal[]>;
    decide(input: DecideCoachProposalInput): Promise<CoachProposal>;
    /** A workout plan proposal; the plan only changes when the person decides. */
    proposeWorkout(input: RequestCoachWorkoutProposalInput): Promise<CoachSendResult>;
    workoutProposals(profileId: string, conversationId: string): Promise<CoachWorkoutProposal[]>;
    decideWorkout(input: DecideCoachWorkoutProposalInput): Promise<CoachWorkoutProposal>;
    conversations(profileId: string): Promise<CoachConversationSummary[]>;
    conversation(profileId: string, conversationId: string): Promise<CoachConversation>;
    deleteConversation(profileId: string, conversationId: string): Promise<null>;
  };
  mealTemplates: {
    list(profileId: string): Promise<MealTemplateDto[]>;
    save(input: SaveMealTemplateInput): Promise<MealTemplateDto>;
    apply(input: ApplyMealTemplateInput): Promise<NutritionDay>;
    remove(profileId: string, id: string): Promise<null>;
  };
  imports?: {
    preview(profileId: string, kind: ImportKind): Promise<ImportPreview | null>;
    confirm(profileId: string, token: string): Promise<ImportResult>;
    cancel(profileId: string, token: string): Promise<null>;
    saveTemplate(profileId: string, kind: ImportKind): Promise<boolean>;
  };
  /** Export of one profile (README §14.3); absent where files cannot be saved. */
  exports?: {
    /** Health exams go in only when `includeHealth` is true (README §27). */
    create(profileId: string, format: ExportFormat, includeHealth: boolean): Promise<ExportResult>;
  };
  /** Profile transfer between computers (README §14.4); desktop only. */
  transfer?: {
    exportProfile(profileId: string): Promise<ExportResult>;
    /** Opens the file dialog and validates the file; null if cancelled. Nothing is written. */
    prepareImport(): Promise<TransferPreview | null>;
    confirmImport(token: string): Promise<TransferImportResult>;
    cancelImport(token: string): Promise<null>;
  };
  /**
   * Account and profile connection (README §29.3); desktop only for now. The
   * password goes to the platform once; the session token never comes back.
   */
  account?: {
    available(): Promise<boolean>;
    status(profileId: string): Promise<AccountStatus>;
    signUp(input: AccountSignUpInput): Promise<null>;
    sendCode(email: string): Promise<null>;
    verify(input: AccountVerifyInput): Promise<null>;
    requestReset(email: string): Promise<null>;
    resetPassword(input: AccountResetPasswordInput): Promise<null>;
    connect(input: AccountConnectInput): Promise<AccountStatus>;
    disconnect(profileId: string): Promise<AccountStatus>;
    /** Syncs now (BACKEND.md §7.3); a failure is in the status. */
    sync(profileId: string): Promise<AccountStatus>;
    /** Signs in and lists the account's profiles not on this computer. */
    listRemote(input: AccountSignInInput): Promise<AccountRemoteProfile[]>;
    download(input: AccountDownloadInput): Promise<{ profileId: string }>;
    /** Sync notices not dismissed yet (BACKEND.md §7.4). */
    notices(profileId: string): Promise<AccountSyncNotice[]>;
    dismissNotice(input: AccountDismissNoticeInput): Promise<null>;
    /** Google sign-in exists in this build (BACKEND.md §6). */
    googleAvailable(): Promise<boolean>;
    /** Signs in with Google in the browser and connects the profile. */
    connectGoogle(profileId: string): Promise<AccountStatus>;
    /** Signs in with Google and lists; the session waits on the platform for the download. */
    listRemoteGoogle(): Promise<AccountRemoteProfile[]>;
    downloadGoogle(profileId: string): Promise<{ profileId: string }>;
    /** Saves the account's server data as JSON (BACKEND.md §14); null when cancelled. */
    exportData(profileId: string): Promise<ExportResult>;
    /** When the account will be deleted; null when not asked. */
    deletion(profileId: string): Promise<AccountDeletionState>;
    sendDeletionCode(profileId: string): Promise<null>;
    /** Confirms with the e-mailed code; the account's profiles here go back to local only. */
    deleteAccount(input: AccountDeleteInput): Promise<AccountDeletion>;
    cancelDeletion(profileId: string): Promise<AccountStatus>;
    /** Accepts the terms of use and privacy policy in force, then syncs. */
    acceptTerms(profileId: string): Promise<AccountStatus>;
  };
  /** Absent on platforms without local data (web, mobile). */
  backup?: {
    status(): Promise<BackupStatus>;
    createManual(): Promise<BackupResult | null>;
    setAutomatic(enabled: boolean): Promise<BackupStatus>;
    chooseExtraDirectory(clear: boolean): Promise<BackupStatus>;
    dismissError(): Promise<BackupStatus>;
    restorable(): Promise<RestorableBackups>;
    prepareRestore(input: PrepareRestoreInput): Promise<RestorePreview | null>;
    /** Stages the backup and restarts the app. */
    restore(token: string): Promise<null>;
  };
}

/** Stable error code of a failed client call, if any. */
export function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined;
}
