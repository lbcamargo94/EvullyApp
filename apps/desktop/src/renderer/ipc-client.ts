import type { EvullyClient } from '@evully/app-core';
import type { EvullyBridge } from '../shared/bridge';
import type { IpcChannel, IpcInput, IpcOutput } from '../shared/ipc-channels';

declare global {
  interface Window {
    evully: EvullyBridge;
  }
}

/** Error raised in the renderer when the main process returns `{ ok: false }`. */
export class IpcError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<C extends IpcChannel>(channel: C, input: IpcInput<C>): Promise<IpcOutput<C>> {
  const result = await window.evully.invoke(channel, input);
  if (!result.ok) throw new IpcError(result.error.code, result.error.message);
  return result.data;
}

/** Desktop implementation of the screens' data port (FRONTEND.md §3.2). */
export const ipcEvullyClient: EvullyClient = {
  app: {
    info: () => call('app:info', undefined),
    legal: () => call('app:legal', undefined),
    openLogs: () => call('app:open-logs', undefined),
  },
  recovery: {
    status: () => call('recovery:status', undefined),
  },
  profiles: {
    list: () => call('profiles:list', undefined),
    get: (id) => call('profiles:get', { id }),
    create: (input) => call('profiles:create', input),
    update: (input) => call('profiles:update', input),
    listArchived: () => call('profiles:list-archived', undefined),
    archive: (id) => call('profiles:archive', { id }),
    restore: (id) => call('profiles:restore', { id }),
    deletePermanently: (input) => call('profiles:delete-permanently', input),
  },
  updates: {
    status: () => call('updates:status', undefined),
    check: () => call('updates:check', undefined),
    install: () => call('updates:install', undefined),
  },
  settings: {
    get: () => call('settings:get', undefined),
    update: (input) => call('settings:update', input),
    acceptHealthNotice: () => call('settings:accept-health-notice', undefined),
  },
  tracking: {
    getState: (profileId) => call('tracking:get-state', { profileId }),
    accept: (input) => call('tracking:accept', input),
    skip: (profileId) => call('tracking:skip', { profileId }),
    catalog: () => call('tracking:catalog', undefined),
    setWeightDisplay: (profileId, weightDisplay) =>
      call('tracking:set-weight-display', { profileId, weightDisplay }),
    setMeasurements: (profileId, measurementTypeIds) =>
      call('tracking:set-measurements', { profileId, measurementTypeIds }),
  },
  projects: {
    getActive: (profileId) => call('projects:get-active', { profileId }),
    list: (profileId) => call('projects:list', { profileId }),
    create: (input) => call('projects:create', input),
    update: (input) => call('projects:update', input),
    complete: (profileId, id) => call('projects:complete', { profileId, id }),
    setRateBand: (input) => call('projects:set-rate-band', input),
  },
  weights: {
    list: (profileId) => call('weights:list', { profileId }),
    summary: (profileId) => call('weights:summary', { profileId }),
    register: (input) => call('weights:register', input),
    update: (input) => call('weights:update', input),
    remove: (profileId, id) => call('weights:delete', { profileId, id }),
  },
  measurements: {
    list: (profileId) => call('measurements:list', { profileId }),
    summary: (profileId) => call('measurements:summary', { profileId }),
    register: (input) => call('measurements:register', input),
    update: (input) => call('measurements:update', input),
    remove: (profileId, id) => call('measurements:delete', { profileId, id }),
  },
  tags: {
    list: (profileId) => call('tags:list', { profileId }),
    create: (input) => call('tags:create', input),
    rename: (input) => call('tags:rename', input),
    remove: (profileId, id) => call('tags:remove', { profileId, id }),
  },
  foods: {
    list: () => call('foods:list', undefined),
    create: (input) => call('foods:create', input),
    update: (input) => call('foods:update', input),
    remove: (id) => call('foods:remove', { id }),
    useReference: (code) => call('foods:use-reference', { code }),
  },
  nutrition: {
    day: (profileId, date) => call('nutrition:day', { profileId, date }),
    history: (profileId) => call('nutrition:history', { profileId }),
    add: (input) => call('nutrition:add', input),
    updateQuantity: (profileId, id, quantity) =>
      call('nutrition:update-quantity', { profileId, id, quantity }),
    setConsumed: (profileId, id, consumed) =>
      call('nutrition:set-consumed', { profileId, id, consumed }),
    setMealConsumed: (input) => call('nutrition:set-meal-consumed', input),
    remove: (profileId, id) => call('nutrition:remove', { profileId, id }),
    copyMeal: (input) => call('nutrition:copy-meal', input),
  },
  nutritionPreferences: {
    get: (profileId) => call('nutrition-preferences:get', { profileId }),
    answer: (input) => call('nutrition-preferences:answer', input),
    skip: (profileId) => call('nutrition-preferences:skip', { profileId }),
  },
  nutritionReference: {
    dataset: () => call('nutrition-reference:dataset', undefined),
  },
  nutritionTargets: {
    current: (profileId) => call('nutrition-targets:current', { profileId }),
    set: (input) => call('nutrition-targets:set', input),
  },
  water: {
    add: (input) => call('water:add', input),
    remove: (profileId, id) => call('water:remove', { profileId, id }),
  },
  exercises: {
    list: (profileId) => call('exercises:list', { profileId }),
    create: (input) => call('exercises:create', input),
    update: (input) => call('exercises:update', input),
    deactivate: (profileId, id) => call('exercises:deactivate', { profileId, id }),
    history: (profileId, exerciseId) => call('exercises:history', { profileId, exerciseId }),
    setIncrement: (profileId, exerciseId, loadIncrementKg) =>
      call('exercises:set-increment', { profileId, exerciseId, loadIncrementKg }),
  },
  workoutPlans: {
    list: (profileId) => call('workout-plans:list', { profileId }),
    create: (profileId, name) => call('workout-plans:create', { profileId, name }),
    update: (profileId, id, values) => call('workout-plans:update', { profileId, id, ...values }),
    importTemplate: (profileId, template) =>
      call('workout-plans:import-template', { profileId, template }),
    addDay: (profileId, planId, day) => call('workout-days:add', { profileId, planId, ...day }),
    updateDay: (profileId, id, day) => call('workout-days:update', { profileId, id, ...day }),
    removeDay: (profileId, id) => call('workout-days:remove', { profileId, id }),
    moveDay: (profileId, id, direction) => call('workout-days:move', { profileId, id, direction }),
    addExercise: (profileId, dayId, exerciseId, prescription) =>
      call('plan-exercises:add', { profileId, dayId, exerciseId, prescription }),
    updateExercise: (profileId, id, prescription) =>
      call('plan-exercises:update', { profileId, id, prescription }),
    removeExercise: (profileId, id) => call('plan-exercises:remove', { profileId, id }),
    moveExercise: (profileId, id, direction) =>
      call('plan-exercises:move', { profileId, id, direction }),
  },
  workoutPreferences: {
    get: (profileId) => call('workout-preferences:get', { profileId }),
    answer: (input) => call('workout-preferences:answer', input),
    skip: (profileId) => call('workout-preferences:skip', { profileId }),
  },
  workoutSessions: {
    stats: (profileId) => call('workout-stats:get', { profileId }),
    open: (profileId) => call('workout-sessions:open', { profileId }),
    start: (profileId, workoutDayId) => call('workout-sessions:start', { profileId, workoutDayId }),
    finish: (profileId, id, notes) => call('workout-sessions:finish', { profileId, id, notes }),
    discard: (profileId, id) => call('workout-sessions:discard', { profileId, id }),
    updateSet: (profileId, id, values) => call('workout-sets:update', { profileId, id, ...values }),
    addSet: (profileId, performanceId) => call('workout-sets:add', { profileId, performanceId }),
    removeSet: (profileId, id) => call('workout-sets:remove', { profileId, id }),
    addExercise: (profileId, sessionId, exerciseId) =>
      call('workout-performances:add', { profileId, sessionId, exerciseId }),
    replaceExercise: (profileId, id, exerciseId) =>
      call('workout-performances:replace', { profileId, id, exerciseId }),
    removeExercise: (profileId, id) => call('workout-performances:remove', { profileId, id }),
  },
  cardio: {
    overview: (profileId) => call('cardio:overview', { profileId }),
    register: (input) => call('cardio:register', input),
    update: (input) => call('cardio:update', input),
    remove: (profileId, id) => call('cardio:delete', { profileId, id }),
    setTarget: (input) => call('cardio-target:set', input),
  },
  reminders: {
    settings: (profileId) => call('reminders:get', { profileId }),
    setSettings: (profileId, settings) => call('reminders:set', { profileId, ...settings }),
    takeOpen: () => call('reminders:take-open', undefined),
  },
  recommendations: {
    list: (profileId) => call('recommendations:list', { profileId }),
    decide: (input) => call('recommendations:decide', input),
    accept: (profileId, id) => call('recommendations:accept', { profileId, id }),
    settings: (profileId) => call('recommendation-settings:get', { profileId }),
    setSettings: (profileId, settings) =>
      call('recommendation-settings:set', { profileId, ...settings }),
  },
  sleep: {
    list: (profileId) => call('sleep:list', { profileId }),
    register: (input) => call('sleep:register', input),
    update: (input) => call('sleep:update', input),
    remove: (profileId, id) => call('sleep:delete', { profileId, id }),
    target: (profileId) => call('sleep-target:get', { profileId }),
    setTarget: (input) => call('sleep-target:set', input),
  },
  health: {
    settings: (profileId) => call('health:settings', { profileId }),
    setEnabled: (profileId, enabled) => call('health:set-settings', { profileId, enabled }),
    list: (profileId) => call('health:list', { profileId }),
    register: (input) => call('health:register', input),
    update: (input) => call('health:update', input),
    remove: (profileId, id) => call('health:delete', { profileId, id }),
    attachDocument: (profileId, examId) => call('health:attach-document', { profileId, examId }),
    openDocument: (profileId, id) => call('health:open-document', { profileId, id }),
    saveDocument: (profileId, id) => call('health:save-document', { profileId, id }),
    removeDocument: (profileId, id) => call('health:remove-document', { profileId, id }),
  },
  coach: {
    settings: (profileId) => call('coach:settings', { profileId }),
    setEnabled: (profileId, enabled) => call('coach:set-enabled', { profileId, enabled }),
    saveKey: (profileId, apiKey) => call('coach:save-key', { profileId, apiKey }),
    removeKey: (profileId) => call('coach:remove-key', { profileId }),
    setModel: (profileId, model) => call('coach:set-model', { profileId, model }),
    testConnection: (profileId) => call('coach:test-connection', { profileId }),
    usage: (profileId) => call('coach:usage', { profileId }),
    send: (input) => call('coach:send', input),
    summary: (input) => call('coach:summary', input),
    checkIn: (input) => call('coach:check-in', input),
    askLocal: (input) => call('coach:ask-local', input),
    exportReport: (input) => call('coach:export-report', input),
    consultQuestions: (profileId) => call('coach:consult-questions', { profileId }),
    addConsultQuestion: (profileId, text) =>
      call('coach:add-consult-question', { profileId, text }),
    removeConsultQuestion: (profileId, id) =>
      call('coach:remove-consult-question', { profileId, id }),
    proposeTarget: (input) => call('coach:propose-target', input),
    proposeLocalTarget: (input) => call('coach:propose-local-target', input),
    proposeLocalWorkout: (input) => call('coach:propose-local-workout', input),
    proposals: (profileId, conversationId) =>
      call('coach:proposals', { profileId, conversationId }),
    decide: (input) => call('coach:decide', input),
    proposeWorkout: (input) => call('coach:propose-workout', input),
    workoutProposals: (profileId, conversationId) =>
      call('coach:workout-proposals', { profileId, conversationId }),
    decideWorkout: (input) => call('coach:decide-workout', input),
    conversations: (profileId) => call('coach:conversations', { profileId }),
    conversation: (profileId, conversationId) =>
      call('coach:conversation', { profileId, conversationId }),
    deleteConversation: (profileId, conversationId) =>
      call('coach:delete-conversation', { profileId, conversationId }),
  },
  habits: {
    list: (profileId) => call('habits:list', { profileId }),
    create: (input) => call('habits:create', input),
    update: (input) => call('habits:update', input),
    deactivate: (profileId, id) => call('habits:deactivate', { profileId, id }),
    move: (profileId, id, direction) => call('habits:move', { profileId, id, direction }),
    addExamples: (profileId) => call('habits:add-examples', { profileId }),
    day: (profileId, date) => call('habits:day', { profileId, date }),
    history: (profileId, habitId) => call('habits:history', { profileId, habitId }),
    log: (profileId, habitId, date, value) =>
      call('habits:log', { profileId, habitId, date, value }),
  },
  mealTemplates: {
    list: (profileId) => call('meal-templates:list', { profileId }),
    save: (input) => call('meal-templates:save', input),
    apply: (input) => call('meal-templates:apply', input),
    remove: (profileId, id) => call('meal-templates:remove', { profileId, id }),
  },
  imports: {
    preview: (profileId, kind) => call('import:preview', { profileId, kind }),
    confirm: (profileId, token) => call('import:confirm', { profileId, token }),
    cancel: (profileId, token) => call('import:cancel', { profileId, token }),
    saveTemplate: (profileId, kind) => call('import:template', { profileId, kind }),
  },
  exports: {
    create: (profileId, format, includeHealth) =>
      call('exports:create', { profileId, format, includeHealth }),
  },
  transfer: {
    exportProfile: (profileId) => call('transfer:export', { profileId }),
    prepareImport: () => call('transfer:prepare-import', undefined),
    confirmImport: (token) => call('transfer:import', { token }),
    cancelImport: (token) => call('transfer:cancel', { token }),
  },
  account: {
    available: () => call('account:available', undefined),
    status: (profileId) => call('account:status', { profileId }),
    signUp: (input) => call('account:sign-up', input),
    sendCode: (email) => call('account:send-code', { email }),
    verify: (input) => call('account:verify', input),
    requestReset: (email) => call('account:request-reset', { email }),
    resetPassword: (input) => call('account:reset-password', input),
    connect: (input) => call('account:connect', input),
    disconnect: (profileId) => call('account:disconnect', { profileId }),
    sync: (profileId) => call('account:sync', { profileId }),
    listRemote: (input) => call('account:list-remote', input),
    download: (input) => call('account:download', input),
    notices: (profileId) => call('account:notices', { profileId }),
    dismissNotice: (input) => call('account:dismiss-notice', input),
    googleAvailable: () => call('account:google-available', undefined),
    connectGoogle: (profileId) => call('account:connect-google', { profileId }),
    listRemoteGoogle: () => call('account:list-remote-google', undefined),
    downloadGoogle: (profileId) => call('account:download-google', { profileId }),
    exportData: (profileId) => call('account:export', { profileId }),
    deletion: (profileId) => call('account:deletion', { profileId }),
    sendDeletionCode: (profileId) => call('account:deletion-code', { profileId }),
    deleteAccount: (input) => call('account:delete', input),
    cancelDeletion: (profileId) => call('account:cancel-deletion', { profileId }),
    acceptTerms: (profileId) => call('account:accept-terms', { profileId }),
  },
  backup: {
    status: () => call('backup:status', undefined),
    createManual: () => call('backup:create-manual', undefined),
    setAutomatic: (automaticEnabled) => call('backup:set-automatic', { automaticEnabled }),
    chooseExtraDirectory: (clear) => call('backup:choose-extra-directory', { clear }),
    dismissError: () => call('backup:dismiss-error', undefined),
    restorable: () => call('backup:restorable', undefined),
    prepareRestore: (input) => call('backup:prepare-restore', input),
    restore: (token) => call('backup:restore', { token }),
  },
};
