import {
  buildCoachContext,
  localToday,
  useDecideCoachWorkoutProposal,
  useRequestCoachWorkoutProposal,
  useWorkoutPlans,
  type CoachContextSources,
  type CoachModule,
} from '@evully/app-core';
import type { CoachWorkoutChange, CoachWorkoutProposal } from '@evully/contracts';
import { Alert, Badge, Button, Checkbox, ConfirmDialog, Field, NativeSelect } from '@evully/ui';
import { useState } from 'react';
import { coachMessages, proposalMessages, workoutProposalMessages as m } from './messages.pt-BR';

/** Workout proposals go with the last 30 days, like the target ones (README §21.5). */
const PROPOSAL_DAYS = 30;

/** Active plans with exercises; the first one unless the person chose another. */
function useProposalPlan(profileId: string) {
  const { data: plans = [] } = useWorkoutPlans(profileId);
  const usable = plans.filter(
    (p) => p.status === 'active' && p.days.some((d) => d.exercises.length > 0),
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const planId = usable.some((p) => p.id === chosen) ? chosen : (usable[0]?.id ?? null);
  return { usable, planId, setChosen };
}

/** Why a proposal cannot be asked yet; the rules need only a plan. */
function blockedBy(planId: string | null, ai: boolean, modules: CoachModule[]): string | null {
  if (!planId) return m.needsPlan;
  return ai && !modules.includes('training') ? m.needsTraining : null;
}

/** "Propor ajuste de treino": one active plan with exercises and the Treinos module. */
export function WorkoutProposalActions({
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
  const { usable, planId, setChosen } = useProposalPlan(profileId);
  const propose = useRequestCoachWorkoutProposal(profileId, !ai);
  const failure =
    propose.data && !propose.data.ok ? coachMessages.errors[propose.data.error] : null;
  const blocked = blockedBy(planId, ai, modules);

  const ask = () => {
    if (propose.isPending || blocked || !planId) return;
    const sent: CoachModule[] = ai ? modules : ['training'];
    const context = buildCoachContext(sources, sent, PROPOSAL_DAYS, localToday());
    propose.mutate(
      { planId, context },
      { onSuccess: (result) => result.ok && onStarted(result.conversation.id) },
    );
  };

  return (
    <section aria-labelledby="coach-workout-title" className="flex flex-col gap-2">
      <h2 id="coach-workout-title" className="text-body font-medium">
        {m.title}
      </h2>
      <p className="text-caption text-text-muted">{blocked ?? (ai ? m.hint : m.localHint)}</p>
      {usable.length > 1 && (
        <Field id="coach-workout-plan" label={m.plan}>
          <NativeSelect
            id="coach-workout-plan"
            value={planId ?? ''}
            onChange={(e) => setChosen(e.target.value)}
          >
            {usable.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <div>
        <Button
          variant="secondary"
          disabled={blocked !== null}
          busy={propose.isPending}
          onClick={ask}
        >
          {ai ? m.proposeWorkout : m.reviewWorkout}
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

function Change({ change, skipped }: { change: CoachWorkoutChange; skipped: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-caption text-text-muted">
        {m.changeLabel(change.day, change.before.exercise)}
      </span>
      <span className="text-body">
        {m.state(change.before)} → <strong>{m.state(change.after)}</strong>
      </span>
      {skipped && <span className="text-caption text-text-muted">{m.notApplied}</span>}
    </div>
  );
}

/** The proposal under the Coach's answer, with Aceitar, Editar and Rejeitar (README §21.2). */
export function WorkoutProposalCard({
  profileId,
  proposal,
}: {
  profileId: string;
  proposal: CoachWorkoutProposal;
}) {
  const decide = useDecideCoachWorkoutProposal(profileId, proposal.conversationId);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const open = proposal.status === 'open';
  const applied = new Set(proposal.applied?.map((c) => c.planExerciseId));
  const decidedWithChanges = proposal.applied !== null;

  const accept = () =>
    decide.mutate(
      { proposalId: proposal.id, decision: { action: 'accept' } },
      { onSettled: () => setConfirming(false) },
    );

  return (
    <div className="flex flex-col gap-3 rounded-sm border border-border bg-surface-muted p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-body font-medium">{m.cardTitle(proposal.planName)}</span>
        <Badge size="sm" tone={open ? 'caution' : 'neutral'}>
          {proposalMessages.status[proposal.status]}
        </Badge>
      </div>
      {!editing && (
        <ul className="flex flex-col gap-2">
          {proposal.proposed.map((change) => (
            <li key={change.planExerciseId}>
              <Change
                change={change}
                skipped={decidedWithChanges && !applied.has(change.planExerciseId)}
              />
            </li>
          ))}
        </ul>
      )}
      {proposal.decidedAt && (
        <p className="text-caption text-text-muted">
          {proposalMessages.decided(proposal.status, proposal.decidedAt)}
        </p>
      )}
      {open && proposal.stale && <p className="text-caption text-text-muted">{m.stale}</p>}
      {open && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button
            busy={decide.isPending}
            onClick={() => (proposal.stale ? setConfirming(true) : accept())}
          >
            {proposalMessages.accept}
          </Button>
          <Button variant="secondary" disabled={decide.isPending} onClick={() => setEditing(true)}>
            {proposalMessages.edit}
          </Button>
          <Button
            variant="ghost"
            disabled={decide.isPending}
            onClick={() =>
              decide.mutate({ proposalId: proposal.id, decision: { action: 'reject' } })
            }
          >
            {proposalMessages.reject}
          </Button>
        </div>
      )}
      {open && editing && (
        <ChooseChanges
          changes={proposal.proposed}
          busy={decide.isPending}
          onCancel={() => setEditing(false)}
          onSave={(keep) =>
            decide.mutate(
              { proposalId: proposal.id, decision: { action: 'edit', keep } },
              { onSuccess: () => setEditing(false) },
            )
          }
        />
      )}
      {decide.isError && (
        <Alert tone="danger" title={proposalMessages.decideErrorTitle}>
          {proposalMessages.decideError}
        </Alert>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={m.staleTitle}
        description={m.staleBody}
        confirmLabel={proposalMessages.accept}
        cancelLabel={coachMessages.cancel}
        busy={decide.isPending}
        onConfirm={accept}
      />
    </div>
  );
}

/** "Editar": keep only some changes; no numbers are typed (README §22). */
function ChooseChanges({
  changes,
  busy,
  onCancel,
  onSave,
}: {
  changes: readonly CoachWorkoutChange[];
  busy: boolean;
  onCancel: () => void;
  onSave: (keep: string[]) => void;
}) {
  const [keep, setKeep] = useState(() => changes.map((c) => c.planExerciseId));
  const toggle = (id: string, on: boolean) =>
    setKeep((ids) => (on ? [...ids, id] : ids.filter((x) => x !== id)));

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-caption text-text-muted">{m.editHint}</legend>
      {changes.map((change) => {
        const id = `workout-change-${change.planExerciseId}`;
        return (
          <div key={change.planExerciseId} className="flex items-start gap-3">
            <Checkbox
              id={id}
              checked={keep.includes(change.planExerciseId)}
              onChange={(e) => toggle(change.planExerciseId, e.target.checked)}
              className="mt-1"
            />
            <label htmlFor={id} className="cursor-pointer">
              <Change change={change} skipped={false} />
            </label>
          </div>
        );
      })}
      {keep.length === 0 && <p className="text-caption text-text-muted">{m.keepOne}</p>}
      <div className="flex flex-wrap gap-2">
        <Button busy={busy} disabled={keep.length === 0} onClick={() => onSave(keep)}>
          {m.saveEdited}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {coachMessages.cancel}
        </Button>
      </div>
    </fieldset>
  );
}
