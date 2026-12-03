import type {
  CoachConversation,
  CoachConversationKind,
  CoachConversationSummary,
  CoachError,
  CoachProvider,
  CoachProposalStatus,
  CoachPurpose,
  CoachTargetValues,
  CoachWorkoutChange,
} from '@evully/contracts';
import type {
  CoachItemOptions,
  CoachPlanSnapshot,
  CoachReport,
  CoachTargetOptions,
} from '@evully/domain';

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
  | { ok: true; modelIds: string[] }
  | { ok: false; error: Exclude<CoachError, 'no_key' | 'no_model'> };

/** The AI provider behind one interface (README §21.3); no SDK reaches the domain. */
export interface AIProvider {
  readonly id: CoachProvider;
  /** Checks the key with a request that uses no tokens and lists the models it can use. */
  checkKey(apiKey: string): Promise<CoachConnectionCheck>;
  /** One answer; the provider is asked not to keep the conversation. */
  chat(request: CoachChatRequest): Promise<CoachChatResult>;
}

export interface CoachChatRequest {
  apiKey: string;
  model: string;
  instructions: string;
  /** Earlier messages and the new one, oldest first. */
  messages: { role: 'user' | 'assistant'; content: string }[];
  /** A strict JSON Schema the answer must follow (structured output). */
  format?: { name: string; schema: Record<string, unknown> };
}

export type CoachChatResult =
  | { ok: true; text: string; inputTokens: number | null; outputTokens: number | null }
  | { ok: false; error: Exclude<CoachError, 'no_key' | 'no_model'> };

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

export interface CoachMessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  promptVersion: string | null;
  /** The context JSON exactly as sent, on the person's messages. */
  contextJson: string | null;
  earlierMessages: number | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: string;
}

/** One question and its answer, written together. */
export interface CoachExchange {
  conversationId: string;
  /** Set when the exchange starts the conversation. */
  newConversation: { title: string; kind: CoachConversationKind } | null;
  at: string;
  messages: [CoachMessageRecord, CoachMessageRecord];
}

/** A nutrition target proposal and its decision (README §21.5). */
export interface CoachProposalRecord {
  id: string;
  profileId: string;
  conversationId: string;
  messageId: string;
  promptVersion: string;
  baseTargetId: string;
  base: CoachTargetValues;
  options: CoachTargetOptions;
  proposed: CoachTargetValues;
  status: CoachProposalStatus;
  applied: CoachTargetValues | null;
  targetId: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface CoachProposalDecision {
  status: Exclude<CoachProposalStatus, 'open'>;
  applied: CoachTargetValues | null;
  targetId: string | null;
  decidedAt: string;
}

/** Proposals of one profile (README §6.1); a decision is written once. */
export interface CoachProposalRepository {
  insert(record: CoachProposalRecord): Promise<void>;
  get(profileId: string, id: string): Promise<CoachProposalRecord | null>;
  listByConversation(profileId: string, conversationId: string): Promise<CoachProposalRecord[]>;
  /** Records the decision only while the proposal is open; false when it was not. */
  decide(profileId: string, id: string, decision: CoachProposalDecision): Promise<boolean>;
}

/** A workout plan proposal (README §21.5, alpha.5); the plan id is its base. */
export interface CoachWorkoutProposalRecord {
  id: string;
  profileId: string;
  conversationId: string;
  messageId: string;
  promptVersion: string;
  planId: string;
  base: CoachPlanSnapshot;
  options: CoachItemOptions[];
  proposed: CoachWorkoutChange[];
  status: CoachProposalStatus;
  applied: CoachWorkoutChange[] | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface CoachWorkoutDecision {
  status: Exclude<CoachProposalStatus, 'open'>;
  applied: CoachWorkoutChange[] | null;
  decidedAt: string;
}

/** Workout proposals of one profile (README §6.1); a decision is written once. */
export interface CoachWorkoutProposalRepository {
  insert(record: CoachWorkoutProposalRecord): Promise<void>;
  get(profileId: string, id: string): Promise<CoachWorkoutProposalRecord | null>;
  listByConversation(
    profileId: string,
    conversationId: string,
  ): Promise<CoachWorkoutProposalRecord[]>;
  /** Records the decision only while the proposal is open; false when it was not. */
  decide(profileId: string, id: string, decision: CoachWorkoutDecision): Promise<boolean>;
}

export interface ConsultQuestionRecord {
  id: string;
  text: string;
  createdAt: string;
}

/** Questions for the consultation (README §21.6), per profile; soft delete only. */
export interface ConsultQuestionRepository {
  /** Oldest first, without deleted ones. */
  list(profileId: string): Promise<ConsultQuestionRecord[]>;
  insert(profileId: string, question: ConsultQuestionRecord): Promise<void>;
  /** False when the question is not this profile's or was already removed. */
  softDelete(profileId: string, id: string, at: string): Promise<boolean>;
}

/** Saves the report for the professional as a PDF made on the computer (README §21.6). */
export interface CoachReportFiles {
  /** Asks where to save; null when the person cancels. Returns the file name. */
  savePdf(defaultFileName: string, report: CoachReport): Promise<string | null>;
}

/** Conversations of one profile (README §6.1); soft delete only. */
export interface CoachConversationRepository {
  /** Newest first, without deleted ones. */
  list(profileId: string): Promise<CoachConversationSummary[]>;
  /** The conversation with its messages, oldest first, or null. */
  get(
    profileId: string,
    conversationId: string,
  ): Promise<(Omit<CoachConversation, 'messages'> & { messages: CoachMessageRecord[] }) | null>;
  append(profileId: string, exchange: CoachExchange): Promise<void>;
  softDelete(profileId: string, conversationId: string, at: string): Promise<void>;
}
