import {
  errorCode,
  useAccountDeletion,
  useCancelDeletion,
  useDeleteAccount,
  useExportAccount,
  useSendDeletionCode,
} from '@evully/app-core';
import { accountDeleteInputSchema } from '@evully/contracts';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Field,
  Input,
} from '@evully/ui';
import { useState, type FormEvent } from 'react';
import { accountMessages as m } from './messages.pt-BR';

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });

/** A deletion date as shown in the account section. */
export function deletionDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

function messageOf(error: unknown): string {
  return m.errors[errorCode(error) ?? ''] ?? m.genericError;
}

/**
 * "Seus dados na conta" (BACKEND.md §6, §14): export what the server keeps,
 * or delete the account with a code sent by e-mail. `onDeleted` gets the
 * date of the permanent deletion.
 */
export function AccountData({
  profileId,
  accountEmail,
  onDeleted,
}: {
  profileId: string;
  accountEmail: string;
  onDeleted: (dueAt: string) => void;
}) {
  const exportData = useExportAccount(profileId);
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="account-data-title" className="flex flex-col gap-2 pt-2">
      <h3 id="account-data-title" className="text-body font-semibold">
        {m.dataTitle}
      </h3>
      <p className="text-caption text-text-muted">{m.dataBody}</p>
      {exportData.isError && <Alert tone="caution" title={messageOf(exportData.error)} />}
      {exportData.data && (
        <p className="text-caption text-text-muted" aria-live="polite">
          {m.exported(exportData.data.fileName)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => exportData.mutate()}
          disabled={exportData.isPending}
        >
          {exportData.isPending ? m.exporting : m.exportData}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(true)}>
          {m.deleteAccount}
        </Button>
      </div>
      {open && (
        <DeleteAccountDialog
          profileId={profileId}
          accountEmail={accountEmail}
          onClose={() => setOpen(false)}
          onDeleted={onDeleted}
        />
      )}
    </section>
  );
}

function DeleteAccountDialog({
  profileId,
  accountEmail,
  onClose,
  onDeleted,
}: {
  profileId: string;
  accountEmail: string;
  onClose: () => void;
  onDeleted: (dueAt: string) => void;
}) {
  const exportData = useExportAccount(profileId);
  const sendCode = useSendDeletionCode(profileId);
  const remove = useDeleteAccount(profileId);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const busy = sendCode.isPending || remove.isPending;

  const send = async () => {
    setError(null);
    try {
      await sendCode.mutateAsync();
      setSent(true);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = accountDeleteInputSchema.safeParse({ profileId, code });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? m.genericError);
      return;
    }
    setError(null);
    try {
      const { dueAt } = await remove.mutateAsync(parsed.data.code);
      onDeleted(dueAt);
      onClose();
    } catch (e) {
      setError(messageOf(e));
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{m.deleteTitle}</DialogTitle>
        <DialogDescription>
          {sent ? m.deleteCodeSent(accountEmail) : m.deleteBody}
        </DialogDescription>
        {error && <Alert tone="caution" title={error} />}
        {sent ? (
          <form onSubmit={(e) => void confirm(e)} className="flex flex-col gap-3" noValidate>
            <Field id="delete-code" label={m.code}>
              <Input
                id="delete-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Button type="button" variant="ghost" onClick={() => void send()} disabled={busy}>
                {m.resendCode}
              </Button>
              <Button type="submit" variant="danger" disabled={busy}>
                {remove.isPending ? m.deleting : m.confirmDelete}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-caption text-text-muted">{m.deleteExportFirst}</p>
            {exportData.data && (
              <p className="text-caption text-text-muted" aria-live="polite">
                {m.exported(exportData.data.fileName)}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
                {m.cancel}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => exportData.mutate()}
                disabled={busy || exportData.isPending}
              >
                {exportData.isPending ? m.exporting : m.exportData}
              </Button>
              <Button type="button" variant="danger" onClick={() => void send()} disabled={busy}>
                {sendCode.isPending ? m.sendingCode : m.sendDeleteCode}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The account waits for deletion: sync is paused until it is cancelled. */
export function DeletionPending({ profileId }: { profileId: string }) {
  const deletion = useAccountDeletion(profileId, true);
  const cancel = useCancelDeletion(profileId);
  const dueAt = deletion.data?.dueAt ?? null;
  return (
    <Alert tone="caution" title={m.deletionPendingTitle(dueAt ? deletionDate(dueAt) : null)}>
      <span className="flex flex-col items-start gap-2">
        <span>{m.deletionPendingBody}</span>
        {cancel.isError && <span role="alert">{messageOf(cancel.error)}</span>}
        <Button
          type="button"
          variant="secondary"
          onClick={() => cancel.mutate()}
          disabled={cancel.isPending}
        >
          {cancel.isPending ? m.cancellingDeletion : m.cancelDeletion}
        </Button>
      </span>
    </Alert>
  );
}
