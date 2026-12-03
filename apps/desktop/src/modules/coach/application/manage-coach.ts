import type {
  CoachConnection,
  CoachSettings,
  CoachUsage,
  SaveCoachKeyInput,
  SetCoachEnabledInput,
  SetCoachModelInput,
} from '@evully/contracts';
import { openAiChatModels, usageTotals, ValidationError } from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import type { HealthExamRepository } from '../../health/ports/health-repository';
import type { FoodLogRepository } from '../../nutrition/ports/food-log-repository';
import type { NutritionTargetRepository } from '../../nutrition/ports/targets-water-repository';
import type { ProfileRepository } from '../../profiles/ports/profile-repository';
import type { SettingsRepository } from '../../settings/ports/settings-repository';
import type { ProjectRepository } from '../../tracking/ports/project-repository';
import type { WeightRepository } from '../../weights/ports/weight-repository';
import type { Clock, IdGenerator } from '../../shared/ports';
import type { ExerciseRepository } from '../../workouts/ports/exercise-repository';
import type { SessionRepository } from '../../workouts/ports/session-repository';
import type { WorkoutPlanRepository } from '../../workouts/ports/workout-plan-repository';
import type {
  CoachReportFiles,
  ConsultQuestionRepository,
  AIProvider,
  CoachConversationRepository,
  CoachProposalRepository,
  CoachSecretStore,
  CoachUsageRecord,
  CoachUsageRepository,
  CoachWorkoutProposalRepository,
} from '../ports/coach-ports';

export interface CoachDeps {
  /** The Coach is offered in this build (README §21.5); hidden until the real-key test. */
  available: boolean;
  profiles: ProfileRepository;
  settings: SettingsRepository;
  secrets: CoachSecretStore;
  provider: AIProvider;
  usage: CoachUsageRepository;
  conversations: CoachConversationRepository;
  proposals: CoachProposalRepository;
  /** Read for the target in force; an accepted proposal adds one (README §9.6). */
  targets: NutritionTargetRepository;
  workoutProposals: CoachWorkoutProposalRepository;
  /** Read for the plan and the catalog; an accepted proposal changes the plan (README §10.2). */
  plans: WorkoutPlanRepository;
  exercises: ExerciseRepository;
  /** Read by the local Coach's proposal rules (README §21.6). */
  weights: WeightRepository;
  projects: ProjectRepository;
  foodLogs: FoodLogRepository;
  sessions: SessionRepository;
  /** The report for the professional (README §21.6). */
  consultQuestions: ConsultQuestionRepository;
  healthExams: HealthExamRepository;
  reportFiles: CoachReportFiles;
  clock: Clock;
  ids: IdGenerator;
}

/** Per-profile settings (README §21.5): the Coach starts off. */
export const COACH_ENABLED_KEY = 'coach_enabled';
export const COACH_CONSENT_KEY = 'coach_consent_accepted_at';
export const COACH_MODEL_KEY = 'coach_model';

const DAY_MS = 86_400_000;
const RECENT_ENTRIES = 20;

async function settingsOf(deps: CoachDeps, profileId: string): Promise<CoachSettings> {
  const [enabled, consent, model, hasKey] = await Promise.all([
    deps.settings.get(profileId, COACH_ENABLED_KEY),
    deps.settings.get(profileId, COACH_CONSENT_KEY),
    deps.settings.get(profileId, COACH_MODEL_KEY),
    deps.secrets.has(profileId),
  ]);
  return {
    available: deps.available,
    enabled: deps.available && enabled === true,
    consentAcceptedAt: typeof consent === 'string' ? consent : null,
    provider: deps.provider.id,
    model: typeof model === 'string' ? model : null,
    hasKey,
    encryptionAvailable: deps.secrets.available(),
  };
}

function unavailableGuard(deps: CoachDeps): void {
  if (!deps.available) {
    throw new ValidationError('coach.unavailable', 'The Coach is not offered in this build');
  }
}

export async function enabledProfile(deps: CoachDeps, profileId: string): Promise<CoachSettings> {
  await new GetProfile(deps.profiles).execute({ id: profileId });
  unavailableGuard(deps);
  const current = await settingsOf(deps, profileId);
  if (!current.enabled) throw new ValidationError('coach.disabled', 'The Coach is turned off');
  return current;
}

export class GetCoachSettings {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<CoachSettings> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    return settingsOf(this.deps, profileId);
  }
}

/**
 * Turns the Coach on or off. Turning it on records when the consent was
 * accepted (the window shows it first, README §27); turning it off keeps the
 * key, which has its own "Remover chave".
 */
export class SetCoachEnabled {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, enabled }: SetCoachEnabledInput): Promise<CoachSettings> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    if (enabled) unavailableGuard(this.deps);
    await this.deps.settings.set(profileId, COACH_ENABLED_KEY, enabled);
    const current = await settingsOf(this.deps, profileId);
    if (enabled && current.consentAcceptedAt === null) {
      await this.deps.settings.set(profileId, COACH_CONSENT_KEY, this.deps.clock.nowIso());
    }
    return settingsOf(this.deps, profileId);
  }
}

/** Saves the key encrypted by the operating system (SECURITY.md §2.5). */
export class SaveCoachKey {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, apiKey }: SaveCoachKeyInput): Promise<CoachSettings> {
    await enabledProfile(this.deps, profileId);
    if (!this.deps.secrets.available()) {
      throw new ValidationError('coach.encryption_unavailable', 'The key cannot be protected');
    }
    await this.deps.secrets.save(profileId, apiKey);
    return settingsOf(this.deps, profileId);
  }
}

export class RemoveCoachKey {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<CoachSettings> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    await this.deps.secrets.remove(profileId);
    return settingsOf(this.deps, profileId);
  }
}

export class SetCoachModel {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, model }: SetCoachModelInput): Promise<CoachSettings> {
    await enabledProfile(this.deps, profileId);
    await this.deps.settings.set(profileId, COACH_MODEL_KEY, model);
    return settingsOf(this.deps, profileId);
  }
}

/**
 * "Testar conexão": checks the key with a request that uses no tokens and
 * records the call in the usage log (README §21.4). Failures come back as a
 * result, not an exception, so the screen can explain them.
 */
export class TestCoachConnection {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<CoachConnection> {
    const current = await enabledProfile(this.deps, profileId);
    const checkedAt = this.deps.clock.nowIso();
    const apiKey = await this.deps.secrets.read(profileId);
    if (!apiKey) return { ok: false, error: 'no_key', models: [], checkedAt };

    const check = await this.deps.provider.checkKey(apiKey);
    await this.deps.usage.insert({
      id: this.deps.ids.next(),
      profileId,
      provider: current.provider,
      model: null,
      purpose: 'connection_test',
      promptVersion: null,
      inputTokens: 0,
      outputTokens: 0,
      ok: check.ok,
      error: check.ok ? null : check.error,
      createdAt: checkedAt,
    });
    return check.ok
      ? { ok: true, error: null, models: openAiChatModels(check.modelIds), checkedAt }
      : { ok: false, error: check.error, models: [], checkedAt };
  }
}

const toEntry = ({ profileId: _profileId, ...entry }: CoachUsageRecord) => entry;

/** Recent calls and the totals of the last 30 days (README §21.4). */
export class GetCoachUsage {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<CoachUsage> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    const now = Date.parse(this.deps.clock.nowIso());
    const from = new Date(now - 30 * DAY_MS).toISOString();
    const until = new Date(now + 1).toISOString();
    const [entries, recent] = await Promise.all([
      this.deps.usage.list(profileId, RECENT_ENTRIES),
      this.deps.usage.since(profileId, from),
    ]);
    return { entries: entries.map(toEntry), last30Days: usageTotals(recent, from, until) };
  }
}
