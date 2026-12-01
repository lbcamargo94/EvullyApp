import {
  buildCoachContext,
  COACH_CHAT_INSTRUCTIONS,
  COACH_MODULES,
  COACH_SUMMARY_DAYS,
  coachInstructionsFor,
  localToday,
  useCoachConversation,
  useCoachConversations,
  useCoachProposals,
  useCoachWorkoutProposals,
  useCoachSettings,
  useCurrentProfile,
  useDeleteCoachConversation,
  useRequestCoachSummary,
  useSendCoachMessage,
  type CoachContextSources,
  type CoachModule,
} from '@evully/app-core';
import type {
  CoachMessage,
  CoachProposal,
  CoachSummaryPeriod,
  CoachWorkoutProposal,
} from '@evully/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Field,
  Icon,
  IconButton,
  ScreenHeader,
  SegmentedControl,
} from '@evully/ui';
import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { coachMessages as m, coachModuleLabels, formatCoachDate } from './messages.pt-BR';
import { ProposalActions, ProposalCard } from './proposal-card';
import { WorkoutProposalActions, WorkoutProposalCard } from './workout-proposal-card';
import { useCoachSources } from './use-coach-sources';

type Period = '7' | '15' | '30' | '60';
const PERIODS: readonly Period[] = ['7', '15', '30', '60'];

const textarea =
  'min-h-24 w-full rounded-sm border border-border bg-surface px-3 py-2 text-body text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand';

/**
 * Evully Coach (README §21.5): questions about the profile's own numbers,
 * answered by the provider. The person picks what goes with each question
 * and every question shows exactly what was sent.
 */
export function CoachScreen() {
  const { profileId } = useCurrentProfile();
  const { data: settings } = useCoachSettings(profileId);
  if (!profileId || !settings) return null;
  if (!settings.available) return <Navigate to="/app/settings" replace />;
  if (!settings.enabled) return <Navigate to="/app/settings?tab=coach" replace />;

  return (
    <>
      <ScreenHeader
        title={m.title}
        description={m.subtitle}
        actions={<Badge tone="caution">{m.experimental}</Badge>}
      />
      {(!settings.hasKey || !settings.model) && (
        <Alert
          tone="caution"
          title={m.setupTitle}
          actions={
            <Button asChild variant="secondary">
              <Link to="/app/settings?tab=coach">{m.openSettings}</Link>
            </Button>
          }
        >
          {m.setupBody}
        </Alert>
      )}
      <CoachWorkspace profileId={profileId} />
    </>
  );
}

/** The proposals of a proposal conversation; other conversations have none. */
function useConversationProposals(
  profileId: string,
  conversation: { id: string; kind: string } | undefined,
): CoachProposal[] {
  const id = conversation?.kind === 'proposal' ? conversation.id : null;
  return useCoachProposals(profileId, id).data ?? [];
}

function useConversationWorkoutProposals(
  profileId: string,
  conversation: { id: string; kind: string } | undefined,
): CoachWorkoutProposal[] {
  const id = conversation?.kind === 'proposal' ? conversation.id : null;
  return useCoachWorkoutProposals(profileId, id).data ?? [];
}

function CoachWorkspace({ profileId }: { profileId: string }) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  // Kept here: starting a conversation remounts the chat, the choice stays.
  const [modules, setModules] = useState<CoachModule[]>(['body', 'training']);
  const [period, setPeriod] = useState<Period>('30');
  return (
    <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <ConversationList
        profileId={profileId}
        selected={conversationId}
        onSelect={setConversationId}
      />
      <Chat
        key={conversationId ?? 'new'}
        profileId={profileId}
        conversationId={conversationId}
        onStarted={setConversationId}
        modules={modules}
        onModulesChange={setModules}
        period={period}
        onPeriodChange={setPeriod}
      />
    </div>
  );
}

function ConversationList({
  profileId,
  selected,
  onSelect,
}: {
  profileId: string;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { data: conversations = [] } = useCoachConversations(profileId);
  const remove = useDeleteCoachConversation(profileId);
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null);

  return (
    <Card aria-labelledby="coach-conversations-title" className="gap-3 p-4">
      <h2 id="coach-conversations-title" className="text-heading font-semibold">
        {m.conversations}
      </h2>
      <Button variant="secondary" onClick={() => onSelect(null)}>
        {m.newConversation}
      </Button>
      {conversations.length === 0 ? (
        <p className="text-caption text-text-muted">{m.noConversations}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {conversations.map((c) => (
            <li key={c.id} className="flex items-center gap-1">
              <button
                type="button"
                aria-current={c.id === selected ? 'true' : undefined}
                onClick={() => onSelect(c.id)}
                className="flex min-h-11 min-w-0 flex-1 flex-col rounded-sm px-2 py-1 text-left hover:bg-surface-muted aria-[current=true]:bg-brand-soft"
              >
                <span className="line-clamp-2 text-body">{c.title}</span>
                <span className="flex flex-wrap items-center gap-x-2 text-caption whitespace-nowrap text-text-muted">
                  {c.kind !== 'chat' && <Badge size="sm">{m.kindBadges[c.kind]}</Badge>}
                  {formatCoachDate(c.updatedAt)}
                </span>
              </button>
              <IconButton
                label={m.deleteConversation(c.title)}
                onClick={() => setDeleting({ id: c.id, title: c.title })}
              >
                <Icon icon={Trash2} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={m.deleteTitle}
        description={m.deleteBody}
        confirmLabel={m.deleteConfirm}
        cancelLabel={m.cancel}
        destructive
        busy={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate(deleting.id, {
            onSuccess: () => {
              if (deleting.id === selected) onSelect(null);
              setDeleting(null);
            },
          });
        }}
      />
    </Card>
  );
}

function Chat({
  profileId,
  conversationId,
  onStarted,
  modules,
  onModulesChange,
  period,
  onPeriodChange,
}: {
  profileId: string;
  conversationId: string | null;
  onStarted: (id: string) => void;
  modules: CoachModule[];
  onModulesChange: (modules: CoachModule[]) => void;
  period: Period;
  onPeriodChange: (period: Period) => void;
}) {
  const { data: conversation } = useCoachConversation(profileId, conversationId);
  const proposals = useConversationProposals(profileId, conversation);
  const workoutProposals = useConversationWorkoutProposals(profileId, conversation);
  const sources = useCoachSources(profileId);
  const send = useSendCoachMessage(profileId);
  const [question, setQuestion] = useState('');
  const messages = conversation?.messages ?? [];
  const failure = send.data && !send.data.ok ? m.errors[send.data.error] : null;

  const toggle = (module: CoachModule, on: boolean) =>
    onModulesChange(COACH_MODULES.filter((x) => (x === module ? on : modules.includes(x))));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = question.trim();
    if (!message || send.isPending) return;
    const context = buildCoachContext(sources, modules, Number(period) as 7, localToday());
    send.mutate(
      { conversationId, message, context },
      {
        onSuccess: (result) => {
          if (!result.ok) return;
          setQuestion('');
          if (!conversationId) onStarted(result.conversation.id);
        },
      },
    );
  };

  return (
    <Card aria-label={conversation?.title ?? m.newConversation} className="gap-5">
      {messages.length === 0 ? (
        <NewConversationActions
          profileId={profileId}
          sources={sources}
          modules={modules}
          onStarted={onStarted}
        />
      ) : (
        <ol className="flex flex-col gap-4" aria-live="polite">
          {messages.map((message) => (
            <ChatMessage
              key={message.id}
              message={message}
              proposal={proposals.find((p) => p.messageId === message.id)}
              workoutProposal={workoutProposals.find((p) => p.messageId === message.id)}
              profileId={profileId}
            />
          ))}
        </ol>
      )}

      <form onSubmit={submit} className="flex flex-col gap-4 border-t border-border pt-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-body font-medium">{m.contextTitle}</legend>
          <p className="text-caption text-text-muted">{m.contextHint}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2" role="group" aria-label={m.modulesLabel}>
            {COACH_MODULES.map((module) => (
              <label key={module} className="flex min-h-11 items-center gap-2 text-body">
                <Checkbox
                  checked={modules.includes(module)}
                  onChange={(e) => toggle(module, e.target.checked)}
                />
                {coachModuleLabels[module]}
              </label>
            ))}
          </div>
          <SegmentedControl
            label={m.periodLabel}
            options={PERIODS.map((p) => ({ value: p, label: m.periods[p] }))}
            value={period}
            onChange={onPeriodChange}
          />
        </fieldset>
        <Field id="coach-question" label={m.questionLabel}>
          <textarea
            id="coach-question"
            className={textarea}
            maxLength={2000}
            placeholder={m.questionPlaceholder}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </Field>
        {(failure || send.isError) && (
          <Alert tone="danger" title={m.errorTitle}>
            {failure ?? m.unexpected}
          </Alert>
        )}
        <div>
          <Button type="submit" busy={send.isPending} disabled={!question.trim()}>
            {send.isPending ? m.sending : m.send}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** What a new conversation offers besides a question: summaries and proposals. */
function NewConversationActions(props: {
  profileId: string;
  sources: CoachContextSources;
  modules: CoachModule[];
  onStarted: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-text-muted">{m.emptyChat}</p>
      <SummaryActions {...props} />
      <ProposalActions {...props} />
      <WorkoutProposalActions {...props} />
    </div>
  );
}

const SUMMARY_PERIODS: readonly CoachSummaryPeriod[] = ['week', 'month'];

/** "Resumo da semana" and "Resumo do mês" (README §21.5): only when the person asks. */
function SummaryActions({
  profileId,
  sources,
  modules,
  onStarted,
}: {
  profileId: string;
  sources: CoachContextSources;
  modules: CoachModule[];
  onStarted: (id: string) => void;
}) {
  const summary = useRequestCoachSummary(profileId);
  const failure = summary.data && !summary.data.ok ? m.errors[summary.data.error] : null;
  const ask = (period: CoachSummaryPeriod) => {
    if (summary.isPending) return;
    const context = buildCoachContext(sources, modules, COACH_SUMMARY_DAYS[period], localToday());
    summary.mutate(
      { period, context },
      { onSuccess: (result) => result.ok && onStarted(result.conversation.id) },
    );
  };

  return (
    <section aria-labelledby="coach-summaries-title" className="flex flex-col gap-2">
      <h2 id="coach-summaries-title" className="text-body font-medium">
        {m.summariesTitle}
      </h2>
      <p className="text-caption text-text-muted">
        {modules.length === 0 ? m.summaryNeedsModules : m.summariesHint}
      </p>
      <div className="flex flex-wrap gap-2">
        {SUMMARY_PERIODS.map((period) => (
          <Button
            key={period}
            variant="secondary"
            disabled={modules.length === 0 || summary.isPending}
            busy={summary.isPending && summary.variables.period === period}
            onClick={() => ask(period)}
          >
            {period === 'week' ? m.weekSummary : m.monthSummary}
          </Button>
        ))}
      </div>
      {(failure || summary.isError) && (
        <Alert tone="danger" title={m.summaryErrorTitle}>
          {failure ?? m.summaryUnexpected}
        </Alert>
      )}
    </section>
  );
}

/** The proposal an answer carries, if any. */
function MessageProposals({
  profileId,
  proposal,
  workoutProposal,
}: {
  profileId: string;
  proposal: CoachProposal | undefined;
  workoutProposal: CoachWorkoutProposal | undefined;
}) {
  return (
    <>
      {proposal && (
        <ProposalCard
          profileId={profileId}
          conversationId={proposal.conversationId}
          proposal={proposal}
        />
      )}
      {workoutProposal && <WorkoutProposalCard profileId={profileId} proposal={workoutProposal} />}
    </>
  );
}

function ChatMessage({
  message,
  proposal,
  workoutProposal,
  profileId,
}: {
  message: CoachMessage;
  proposal: CoachProposal | undefined;
  workoutProposal: CoachWorkoutProposal | undefined;
  profileId: string;
}) {
  const [showing, setShowing] = useState(false);
  const mine = message.role === 'user';
  const tokens =
    message.inputTokens === null && message.outputTokens === null
      ? null
      : (message.inputTokens ?? 0) + (message.outputTokens ?? 0);

  return (
    <li
      className={
        mine
          ? 'ml-auto flex max-w-[85%] flex-col gap-1 rounded-lg bg-brand-soft px-4 py-3'
          : 'flex max-w-[85%] flex-col gap-1 rounded-lg border border-border px-4 py-3'
      }
    >
      <span className="text-caption font-medium text-text-muted">
        {mine ? m.you : m.coach} · {formatCoachDate(message.createdAt)}
      </span>
      <p className="whitespace-pre-wrap text-body">{message.content}</p>
      <MessageProposals
        profileId={profileId}
        proposal={proposal}
        workoutProposal={workoutProposal}
      />
      {mine && message.sent && (
        <>
          <Button variant="ghost" className="self-start px-0" onClick={() => setShowing(true)}>
            {m.showSent}
          </Button>
          <Dialog open={showing} onOpenChange={setShowing}>
            <DialogContent>
              <DialogTitle>{m.sentTitle}</DialogTitle>
              <DialogDescription>
                {m.sentDescription(message.sent.promptVersion, message.sent.earlierMessages)}
              </DialogDescription>
              <pre className="max-h-80 overflow-auto rounded-sm bg-surface-muted p-3 text-caption">
                {JSON.stringify(message.sent.context, null, 2)}
              </pre>
              <details>
                <summary className="cursor-pointer text-caption">{m.instructionsTitle}</summary>
                <p className="mt-2 whitespace-pre-wrap text-caption text-text-muted">
                  {coachInstructionsFor(message.sent.promptVersion) ?? COACH_CHAT_INSTRUCTIONS}
                </p>
              </details>
              <Button variant="secondary" className="self-end" onClick={() => setShowing(false)}>
                {m.close}
              </Button>
            </DialogContent>
          </Dialog>
        </>
      )}
      {!mine && (
        <>
          <span className="text-caption text-text-muted">
            {m.answerMeta(message.model, tokens)}
          </span>
          <span className="text-caption text-text-muted">{m.answerNotice}</span>
        </>
      )}
    </li>
  );
}
