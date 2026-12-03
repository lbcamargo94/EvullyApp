import {
  buildCoachContext,
  localToday,
  parseDecimal,
  useDecideCoachProposal,
  useNutritionTarget,
  useRequestCoachProposal,
  type CoachContextSources,
  type CoachModule,
} from '@evully/app-core';
import type { CoachProposal, CoachTargetValues } from '@evully/contracts';
import { Alert, Badge, Button, ConfirmDialog, Field, Input } from '@evully/ui';
import { useState, type FormEvent } from 'react';
import { coachMessages, proposalMessages as m } from './messages.pt-BR';

/** Proposals go with the last 30 days, compared with the 30 before (README §21.5). */
const PROPOSAL_DAYS = 30;

const KEYS = ['caloriesKcal', 'proteinG', 'carbohydrateG', 'fatG'] as const;
type Key = (typeof KEYS)[number];

/** "Propor meta nutricional": needs a target in force and the Nutrição module. */
export function ProposalActions({
  ai,
  profileId,
  sources,
  modules,
  onStarted,
}: {
  /** Without the AI, versioned rules propose (README §21.6). */
  ai: boolean;
  profileId: string;
  sources: CoachContextSources;
  modules: CoachModule[];
  onStarted: (id: string) => void;
}) {
  const { data: target } = useNutritionTarget(profileId);
  const propose = useRequestCoachProposal(profileId, !ai);
  const failure =
    propose.data && !propose.data.ok ? coachMessages.errors[propose.data.error] : null;
  // The rules say what is missing themselves; the AI needs the target and Nutrição.
  const blocked = !ai
    ? null
    : !target
      ? m.needsTarget
      : !modules.includes('nutrition')
        ? m.needsNutrition
        : null;

  const ask = () => {
    if (propose.isPending || blocked) return;
    const sent: CoachModule[] = ai ? modules : ['body', 'nutrition'];
    const context = buildCoachContext(sources, sent, PROPOSAL_DAYS, localToday());
    propose.mutate(
      { context },
      { onSuccess: (result) => result.ok && onStarted(result.conversation.id) },
    );
  };

  return (
    <section aria-labelledby="coach-proposals-title" className="flex flex-col gap-2">
      <h2 id="coach-proposals-title" className="text-body font-medium">
        {m.title}
      </h2>
      <p className="text-caption text-text-muted">{blocked ?? (ai ? m.hint : m.localHint)}</p>
      <div>
        <Button
          variant="secondary"
          disabled={blocked !== null}
          busy={propose.isPending}
          onClick={ask}
        >
          {ai ? m.proposeTarget : m.reviewTarget}
        </Button>
      </div>
      {(failure || propose.isError) && (
        <Alert tone="danger" title={m.errorTitle}>
          {failure ?? m.unexpected}
        </Alert>
      )}
    </section>
  );
}

const shown = (value: number | null) => (value === null ? '—' : m.number(value));

/** The proposal under the Coach's answer, with Aceitar, Editar and Rejeitar (README §21.2). */
export function ProposalCard({
  profileId,
  conversationId,
  proposal,
}: {
  profileId: string;
  conversationId: string;
  proposal: CoachProposal;
}) {
  const decide = useDecideCoachProposal(profileId, conversationId);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const open = proposal.status === 'open';
  const after = proposal.applied ?? proposal.proposed;

  const accept = () =>
    decide.mutate(
      { proposalId: proposal.id, decision: { action: 'accept' } },
      { onSettled: () => setConfirming(false) },
    );

  return (
    <div className="flex flex-col gap-3 rounded-sm border border-border bg-surface-muted p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-body font-medium">{m.cardTitle}</span>
        <Badge size="sm" tone={open ? 'caution' : 'neutral'}>
          {m.status[proposal.status]}
        </Badge>
      </div>
      <table className="w-full text-caption">
        <thead>
          <tr className="text-left text-text-muted">
            <th scope="col" className="py-1 font-medium">
              <span className="sr-only">{m.target}</span>
            </th>
            <th scope="col" className="py-1 font-medium">
              {m.current}
            </th>
            <th scope="col" className="py-1 font-medium">
              {proposal.applied ? m.applied : m.proposed}
            </th>
          </tr>
        </thead>
        <tbody>
          {KEYS.map((key) => (
            <tr key={key} className="border-t border-border">
              <th scope="row" className="py-1 text-left font-normal">
                {m.labels[key]}
              </th>
              <td className="py-1">{shown(proposal.base[key])}</td>
              <td className="py-1 font-medium">{shown(after[key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary className="cursor-pointer text-caption">{m.optionsTitle}</summary>
        <p className="mt-2 text-caption text-text-muted">
          {m.optionsBody(
            proposal.options.calories.map((o) => o.value),
            proposal.options.protein.map((o) => o.value),
          )}
        </p>
      </details>
      {proposal.decidedAt && (
        <p className="text-caption text-text-muted">
          {m.decided(proposal.status, proposal.decidedAt)}
        </p>
      )}
      {open && proposal.stale && <p className="text-caption text-text-muted">{m.stale}</p>}
      {open && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button
            busy={decide.isPending}
            onClick={() => (proposal.stale ? setConfirming(true) : accept())}
          >
            {m.accept}
          </Button>
          <Button variant="secondary" disabled={decide.isPending} onClick={() => setEditing(true)}>
            {m.edit}
          </Button>
          <Button
            variant="ghost"
            disabled={decide.isPending}
            onClick={() =>
              decide.mutate({ proposalId: proposal.id, decision: { action: 'reject' } })
            }
          >
            {m.reject}
          </Button>
        </div>
      )}
      {open && editing && (
        <EditProposal
          initial={proposal.proposed}
          busy={decide.isPending}
          onCancel={() => setEditing(false)}
          onSave={(values) =>
            decide.mutate(
              { proposalId: proposal.id, decision: { action: 'edit', values } },
              { onSuccess: () => setEditing(false) },
            )
          }
        />
      )}
      {decide.isError && (
        <Alert tone="danger" title={m.decideErrorTitle}>
          {m.decideError}
        </Alert>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={m.staleTitle}
        description={m.staleBody}
        confirmLabel={m.accept}
        cancelLabel={coachMessages.cancel}
        busy={decide.isPending}
        onConfirm={accept}
      />
    </div>
  );
}

type Draft = Record<Key, string>;

const draftOf = (values: CoachTargetValues): Draft => ({
  caloriesKcal: String(values.caloriesKcal),
  proteinG: String(values.proteinG),
  carbohydrateG: values.carbohydrateG === null ? '' : String(values.carbohydrateG),
  fatG: values.fatG === null ? '' : String(values.fatG),
});

/** Whole, non-negative numbers; calories and protein are required (README §9.6). */
function parseDraft(draft: Draft): CoachTargetValues | null {
  const read = (raw: string) => {
    const value = raw.trim() ? parseDecimal(raw.trim()) : null;
    return value === null ? null : Math.round(value);
  };
  const values = {
    caloriesKcal: read(draft.caloriesKcal),
    proteinG: read(draft.proteinG),
    carbohydrateG: read(draft.carbohydrateG),
    fatG: read(draft.fatG),
  };
  const filledButInvalid = KEYS.some((k) => draft[k].trim() !== '' && values[k] === null);
  if (filledButInvalid || !values.caloriesKcal || values.proteinG === null) return null;
  if (KEYS.some((k) => (values[k] ?? 0) < 0)) return null;
  return { ...values, caloriesKcal: values.caloriesKcal, proteinG: values.proteinG };
}

function EditProposal({
  initial,
  busy,
  onCancel,
  onSave,
}: {
  initial: CoachTargetValues;
  busy: boolean;
  onCancel: () => void;
  onSave: (values: CoachTargetValues) => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [invalid, setInvalid] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const values = parseDraft(draft);
    setInvalid(values === null);
    if (values) onSave(values);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {KEYS.map((key) => (
          <Field key={key} id={`proposal-${key}`} label={m.fieldLabels[key]}>
            <Input
              id={`proposal-${key}`}
              inputMode="numeric"
              autoComplete="off"
              value={draft[key]}
              onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      {invalid && (
        <p role="alert" className="text-body text-danger">
          {m.invalid}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>
          {m.saveEdited}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {coachMessages.cancel}
        </Button>
      </div>
    </form>
  );
}
