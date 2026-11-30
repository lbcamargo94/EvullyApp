import {
  errorCode,
  useCoachSettings,
  useCoachUsage,
  useRemoveCoachKey,
  useSaveCoachKey,
  useSetCoachEnabled,
  useSetCoachModel,
  useTestCoachConnection,
} from '@evully/app-core';
import { saveCoachKeyInputSchema, type CoachConnection } from '@evully/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  NativeSelect,
  Switch,
} from '@evully/ui';
import { useState, type FormEvent } from 'react';
import { coachSettingsMessages as m } from './messages.pt-BR';

const keyShape = saveCoachKeyInputSchema.shape.apiKey;

/**
 * Settings › Coach (README §21.5): experimental and off by default. Turning
 * it on asks for the consent; the key is typed here, sent to main and never
 * shown again.
 */
export function CoachSection({ profileId }: { profileId: string }) {
  const { data } = useCoachSettings(profileId);
  const setEnabled = useSetCoachEnabled(profileId);
  const [asking, setAsking] = useState(false);
  if (!data) return null;

  return (
    <Card aria-labelledby="coach-settings-title">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h2 id="coach-settings-title" className="text-heading font-semibold">
            {m.title}
          </h2>
          <Badge tone="caution" size="sm">
            {m.experimental}
          </Badge>
        </div>
        <p className="text-caption text-text-muted">{m.description}</p>
      </div>
      <div className="flex items-start justify-between gap-4">
        <label htmlFor="coach-enabled" className="flex flex-col gap-0.5">
          <span className="text-body font-semibold">{m.enable}</span>
          <span className="text-caption text-text-muted">{m.enableHint}</span>
        </label>
        <Switch
          id="coach-enabled"
          checked={data.enabled}
          disabled={setEnabled.isPending}
          onChange={(e) => (e.target.checked ? setAsking(true) : setEnabled.mutate(false))}
        />
      </div>
      {data.enabled && (
        <>
          <p className="text-caption text-text-muted">{m.provider}</p>
          <CoachKey profileId={profileId} hasKey={data.hasKey} canSave={data.encryptionAvailable} />
          {data.hasKey && <CoachConnectionTest profileId={profileId} model={data.model} />}
          <CoachUsageLog profileId={profileId} />
        </>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={m.consentTitle}
        description={m.consentBody}
        confirmLabel={m.consentConfirm}
        cancelLabel={m.cancel}
        busy={setEnabled.isPending}
        onConfirm={() => setEnabled.mutate(true, { onSuccess: () => setAsking(false) })}
      />
    </Card>
  );
}

function CoachKey({
  profileId,
  hasKey,
  canSave,
}: {
  profileId: string;
  hasKey: boolean;
  canSave: boolean;
}) {
  const save = useSaveCoachKey(profileId);
  const remove = useRemoveCoachKey(profileId);
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);

  if (hasKey) {
    return (
      <div className="flex flex-col gap-2">
        <Alert tone="success" title={m.keySaved}>
          {m.keyNotInBackup}
        </Alert>
        <div>
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            {m.removeKey}
          </Button>
        </div>
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={m.removeTitle}
          description={m.removeBody}
          confirmLabel={m.removeConfirm}
          cancelLabel={m.cancel}
          busy={remove.isPending}
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => setConfirming(false) })}
        />
      </div>
    );
  }
  if (!canSave) return <Alert tone="caution" title={m.encryptionUnavailable} />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = keyShape.safeParse(key);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    save.mutate(parsed.data, {
      // The typed key leaves the screen as soon as main has it.
      onSuccess: () => setKey(''),
      onError: (err) =>
        setError(
          errorCode(err) === 'coach.encryption_unavailable'
            ? m.encryptionUnavailable
            : m.genericError,
        ),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field id="coach-key" label={m.keyLabel} hint={m.keyHint} error={error}>
        <Input
          id="coach-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={m.keyPlaceholder}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          aria-invalid={error ? true : undefined}
        />
      </Field>
      <div>
        <Button type="submit" busy={save.isPending} disabled={key.trim() === ''}>
          {m.saveKey}
        </Button>
      </div>
    </form>
  );
}

function CoachConnectionTest({ profileId, model }: { profileId: string; model: string | null }) {
  const test = useTestCoachConnection(profileId);
  const setModel = useSetCoachModel(profileId);
  const [result, setResult] = useState<CoachConnection | null>(null);
  const models = [...new Set([...(result?.models ?? []), ...(model ? [model] : [])])].sort();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          busy={test.isPending}
          onClick={() => test.mutate(undefined, { onSuccess: setResult })}
        >
          {m.test}
        </Button>
        <span className="text-caption text-text-muted">{m.testHint}</span>
      </div>
      {result && (
        <Alert
          tone={result.ok ? 'success' : 'caution'}
          title={
            result.ok ? m.testOk(result.models.length) : m.errors[result.error ?? 'provider_error']
          }
        />
      )}
      {test.isError && <Alert tone="caution" title={m.genericError} />}
      <Field id="coach-model" label={m.model} hint={m.modelHint}>
        <NativeSelect
          id="coach-model"
          value={model ?? ''}
          disabled={models.length === 0 || setModel.isPending}
          onChange={(e) => e.target.value && setModel.mutate(e.target.value)}
        >
          <option value="">{m.noModel}</option>
          {models.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </NativeSelect>
      </Field>
    </div>
  );
}

function CoachUsageLog({ profileId }: { profileId: string }) {
  const { data } = useCoachUsage(profileId);
  if (!data) return null;
  const { calls, inputTokens, outputTokens } = data.last30Days;
  return (
    <section aria-labelledby="coach-usage-title" className="flex flex-col gap-2">
      <h3 id="coach-usage-title" className="text-body font-semibold">
        {m.usageTitle}
      </h3>
      <p className="text-caption text-text-muted">{m.usageHint}</p>
      <p className="text-body">{m.usageTotals(calls, inputTokens + outputTokens)}</p>
      {data.entries.length === 0 ? (
        <p className="text-caption text-text-muted">{m.usageEmpty}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-caption text-text-muted">
          {data.entries.map((e) => (
            <li key={e.id}>
              {m.usageEntry(e.createdAt, m.purposes[e.purpose], e.ok)}
              {e.error && ` · ${m.errors[e.error]}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
