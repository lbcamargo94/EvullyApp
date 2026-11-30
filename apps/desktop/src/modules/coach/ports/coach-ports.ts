import type { CoachError, CoachProvider, CoachPurpose } from '@evully/contracts';

/**
 * The profile's API key (README §21.3), encrypted by the operating system and
 * kept outside the database, so backups and transfers never carry it
 * (SECURITY.md §2.5). Only main reads it; it never reaches the renderer.
 */
export interface CoachSecretStore {
  /** False when the operating system cannot encrypt (the key cannot be saved). */
  available(): boolean;
  has(profileId: string): Promise<boolean>;
  save(profileId: string, apiKey: string): Promise<void>;
  read(profileId: string): Promise<string | null>;
  remove(profileId: string): Promise<void>;
}

export type CoachConnectionCheck =
  { ok: true; modelIds: string[] } | { ok: false; error: Exclude<CoachError, 'no_key'> };

/** The AI provider behind one interface (README §21.3); no SDK reaches the domain. */
export interface AIProvider {
  readonly id: CoachProvider;
  /** Checks the key with a request that uses no tokens and lists the models it can use. */
  checkKey(apiKey: string): Promise<CoachConnectionCheck>;
}

export interface CoachUsageRecord {
  id: string;
  profileId: string;
  provider: CoachProvider;
  model: string | null;
  purpose: CoachPurpose;
  promptVersion: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  ok: boolean;
  error: CoachError | null;
  createdAt: string;
}

/** Usage log, scoped by profile (README §6.1). */
export interface CoachUsageRepository {
  insert(entry: CoachUsageRecord): Promise<void>;
  /** Newest first. */
  list(profileId: string, limit: number): Promise<CoachUsageRecord[]>;
  /** Calls made since the instant, for the totals. */
  since(profileId: string, fromIso: string): Promise<CoachUsageRecord[]>;
}
