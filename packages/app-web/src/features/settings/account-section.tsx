import {
  errorCode,
  useAccountStatus,
  useConnectAccount,
  useConnectGoogle,
  useDisconnectAccount,
  useGoogleAvailable,
  useRequestPasswordReset,
  useResetAccountPassword,
  useSendAccountCode,
  useSignUpAccount,
  useSyncAccount,
  useVerifyAccountEmail,
} from '@evully/app-core';
import {
  accountConnectInputSchema,
  accountEmailInputSchema,
  accountResetPasswordInputSchema,
  accountSignUpInputSchema,
  accountVerifyInputSchema,
  type AccountStatus,
} from '@evully/contracts';
import { Alert, Button, Card, ConfirmDialog, Field, Input } from '@evully/ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { AccountData, deletionDate, DeletionPending } from './account-data';
import { ConsentPending, TermsAgreement } from './account-terms';
import { accountMessages as m } from './messages.pt-BR';
import { SyncNotices } from './sync-notices';

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });
const momentFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

type Mode = 'sign-in' | 'sign-up' | 'verify' | 'forgot' | 'reset';

interface Flow {
  email: string;
  notice: string | null;
  go: (mode: Mode, email: string, notice?: string | null) => void;
}

function messageOf(error: unknown): string {
  return m.errors[errorCode(error) ?? ''] ?? m.genericError;
}

function messageOfCode(code: string): string {
  return m.errors[code] ?? m.genericError;
}

interface Contract {
  safeParse(value: unknown): { success: boolean; error?: { issues: { message: string }[] } };
}

/** First message of an invalid form, from the same contract main validates with. */
function invalid(schema: Contract, value: unknown): string | null {
  const parsed = schema.safeParse(value);
  return parsed.success ? null : (parsed.error?.issues[0]?.message ?? m.genericError);
}

/**
 * Settings › Perfil › Conta Evully (README §29.3): sign in (or create the
 * account) and connect this profile. Shown only where accounts exist; the
 * password goes to main once and the token never comes back.
 */
export function AccountSection({ profileId }: { profileId: string }) {
  const { data } = useAccountStatus(profileId);
  // Date of the deletion just confirmed here; the profile is local only now.
  const [scheduled, setScheduled] = useState<string | null>(null);
  // E-mail of the account created here with the terms accepted; the
  // acceptance is recorded once that same account is connected.
  const [signedUpEmail, setSignedUpEmail] = useState<string | null>(null);
  if (!data?.available) return null;
  return (
    <Card aria-labelledby="account-title">
      <div className="flex flex-col gap-1">
        <h2 id="account-title" className="text-heading font-semibold">
          {m.title}
        </h2>
        <p className="text-caption text-text-muted">{m.description}</p>
      </div>
      {scheduled && !data.connection && (
        <Alert tone="info" title={m.deleteScheduled(deletionDate(scheduled))}>
          {m.deleteScheduledBody}
        </Alert>
      )}
      {data.connection && !data.connection.needsSignIn ? (
        <Connected
          profileId={profileId}
          connection={data.connection}
          onDeleted={setScheduled}
          acceptedAtSignUp={signedUpEmail === data.connection.accountEmail.toLowerCase()}
        />
      ) : (
        <SignedOut
          profileId={profileId}
          status={data}
          onTermsAccepted={(email) => setSignedUpEmail(email.toLowerCase())}
        />
      )}
    </Card>
  );
}

function Connected({
  profileId,
  connection,
  onDeleted,
  acceptedAtSignUp,
}: {
  profileId: string;
  connection: NonNullable<AccountStatus['connection']>;
  onDeleted: (dueAt: string) => void;
  acceptedAtSignUp: boolean;
}) {
  const disconnect = useDisconnectAccount(profileId);
  const sync = useSyncAccount(profileId);
  const [confirming, setConfirming] = useState(false);
  const { lastSyncedAt, pendingChanges, syncError } = connection;
  const deletionPending = syncError === 'account.deletion_pending' && !sync.isError;
  const consentPending = syncError === 'account.consent_pending' && !sync.isError;
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="success" title={m.connectedTo(connection.accountName, connection.accountEmail)}>
        {m.connectedSince(dateFormat.format(new Date(connection.connectedAt)))}
      </Alert>
      <p className="text-caption text-text-muted" aria-live="polite">
        {lastSyncedAt ? m.lastSynced(momentFormat.format(new Date(lastSyncedAt))) : m.neverSynced}
        {pendingChanges > 0 && ` ${m.pending(pendingChanges)}`}
      </p>
      {deletionPending && <DeletionPending profileId={profileId} />}
      {consentPending && (
        <ConsentPending profileId={profileId} acceptedAtSignUp={acceptedAtSignUp} />
      )}
      {!deletionPending && !consentPending && (
        <SyncFailure syncError={syncError} failure={sync.isError ? sync.error : null} />
      )}
      <SyncNotices profileId={profileId} count={connection.notices} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => sync.mutate()} disabled={sync.isPending}>
          {sync.isPending ? m.syncing : m.syncNow}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setConfirming(true)}>
          {m.disconnect}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={m.disconnectTitle}
        description={m.disconnectBody}
        confirmLabel={m.disconnect}
        cancelLabel={m.cancel}
        busy={disconnect.isPending}
        onConfirm={() => disconnect.mutate(undefined, { onSettled: () => setConfirming(false) })}
      />
      {!deletionPending && (
        <AccountData
          profileId={profileId}
          accountEmail={connection.accountEmail}
          onDeleted={onDeleted}
        />
      )}
    </div>
  );
}

/** The last sync failed (stored) or the one just asked for did (`failure`). */
function SyncFailure({ syncError, failure }: { syncError: string | null; failure: unknown }) {
  if (!syncError && !failure) return null;
  return (
    <Alert tone="caution" title={m.syncFailed}>
      {failure ? messageOf(failure) : messageOfCode(syncError ?? '')} {m.syncRetry}
    </Alert>
  );
}

function SignedOut({
  profileId,
  status,
  onTermsAccepted,
}: {
  profileId: string;
  status: AccountStatus;
  onTermsAccepted: (email: string) => void;
}) {
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState(status.connection?.accountEmail ?? '');
  const [notice, setNotice] = useState<string | null>(null);
  const flow: Flow = {
    email,
    notice,
    go: (next, nextEmail, nextNotice = null) => {
      setMode(next);
      setEmail(nextEmail);
      setNotice(nextNotice);
    },
  };
  return (
    <div className="flex flex-col gap-3">
      {status.connection?.needsSignIn && (
        <Alert tone="caution" title={m.needsSignIn}>
          {m.needsSignInHint}
        </Alert>
      )}
      {notice && <Alert tone="success" title={notice} />}
      {mode === 'sign-in' && <SignInForm profileId={profileId} flow={flow} />}
      {mode === 'sign-in' && <GoogleSignIn profileId={profileId} />}
      {mode === 'sign-up' && <SignUpForm flow={flow} onTermsAccepted={onTermsAccepted} />}
      {mode === 'verify' && <VerifyForm flow={flow} />}
      {mode === 'forgot' && <ForgotForm flow={flow} />}
      {mode === 'reset' && <ResetForm flow={flow} />}
    </div>
  );
}

function Form({
  onSubmit,
  error,
  children,
}: {
  onSubmit: () => void;
  error: string | null;
  children: ReactNode;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      {children}
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field id="account-email" label={m.email}>
      <Input
        id="account-email"
        type="email"
        autoComplete="email"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  isNew = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  isNew?: boolean;
}) {
  return (
    <Field id="account-password" label={label} hint={isNew ? m.passwordHint : undefined}>
      <Input
        id="account-password"
        type="password"
        autoComplete={isNew ? 'new-password' : 'current-password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field id="account-code" label={m.code} hint={m.codeHint}>
      <Input
        id="account-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function SignInForm({ profileId, flow }: { profileId: string; flow: Flow }) {
  const connect = useConnectAccount(profileId);
  const sendCode = useSendAccountCode();
  const [email, setEmail] = useState(flow.email);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const input = { profileId, email, password };
    const problem = invalid(accountConnectInputSchema, input);
    if (problem) return setError(problem);
    setError(null);
    connect.mutate(
      { email, password },
      {
        // The typed password leaves the screen as soon as main has it.
        onSettled: () => setPassword(''),
        onError: (err) => {
          if (errorCode(err) !== 'account.email_not_verified') return setError(messageOf(err));
          sendCode.mutate(email);
          flow.go('verify', email, m.errors['account.email_not_verified']);
        },
      },
    );
  };

  return (
    <Form onSubmit={submit} error={error}>
      <EmailField value={email} onChange={setEmail} />
      <PasswordField label={m.password} value={password} onChange={setPassword} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={connect.isPending}>
          {m.signIn}
        </Button>
        <Button type="button" variant="ghost" onClick={() => flow.go('sign-up', email)}>
          {m.createAccount}
        </Button>
        <Button type="button" variant="ghost" onClick={() => flow.go('forgot', email)}>
          {m.forgot}
        </Button>
      </div>
    </Form>
  );
}

/** Google opens in the browser; main keeps the session (BACKEND.md §6). */
function GoogleSignIn({ profileId }: { profileId: string }) {
  const available = useGoogleAvailable();
  const connect = useConnectGoogle(profileId);
  if (!available) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <div>
        <Button
          type="button"
          variant="secondary"
          busy={connect.isPending}
          onClick={() => connect.mutate()}
        >
          {connect.isPending ? m.googleWaiting : m.signInGoogle}
        </Button>
      </div>
      {connect.isError && (
        <p role="alert" className="text-body text-danger">
          {messageOf(connect.error)}
        </p>
      )}
    </div>
  );
}

function SignUpForm({
  flow,
  onTermsAccepted,
}: {
  flow: Flow;
  onTermsAccepted: (email: string) => void;
}) {
  const signUp = useSignUpAccount();
  const [terms, setTerms] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(flow.email);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const input = { name, email, password };
    const problem = invalid(accountSignUpInputSchema, input);
    if (problem) return setError(problem);
    if (!terms) return setError(m.termsRequired);
    setError(null);
    signUp.mutate(input, {
      onSettled: () => setPassword(''),
      onSuccess: () => {
        onTermsAccepted(email.trim());
        flow.go('verify', email.trim());
      },
      onError: (err) => setError(messageOf(err)),
    });
  };

  return (
    <Form onSubmit={submit} error={error}>
      <Field id="account-name" label={m.name}>
        <Input
          id="account-name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <EmailField value={email} onChange={setEmail} />
      <PasswordField label={m.password} value={password} onChange={setPassword} isNew />
      <TermsAgreement id="account-terms" checked={terms} onChange={setTerms} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={signUp.isPending}>
          {m.createAccount}
        </Button>
        <Button type="button" variant="ghost" onClick={() => flow.go('sign-in', email)}>
          {m.haveAccount}
        </Button>
      </div>
    </Form>
  );
}

function VerifyForm({ flow }: { flow: Flow }) {
  const verify = useVerifyAccountEmail();
  const resend = useSendAccountCode();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const input = { email: flow.email, code };
    const problem = invalid(accountVerifyInputSchema, input);
    if (problem) return setError(problem);
    setError(null);
    verify.mutate(input, {
      onSuccess: () => flow.go('sign-in', flow.email, m.verified),
      onError: (err) => setError(messageOf(err)),
    });
  };

  return (
    <Form onSubmit={submit} error={error}>
      <p className="text-body">{flow.email}</p>
      <CodeField value={code} onChange={setCode} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={verify.isPending}>
          {m.confirm}
        </Button>
        <Button
          variant="ghost"
          busy={resend.isPending}
          onClick={() =>
            resend.mutate(flow.email, {
              onSuccess: () => flow.go('verify', flow.email, m.resent),
              onError: (err) => setError(messageOf(err)),
            })
          }
        >
          {m.resend}
        </Button>
        <Button type="button" variant="ghost" onClick={() => flow.go('sign-in', flow.email)}>
          {m.back}
        </Button>
      </div>
    </Form>
  );
}

function ForgotForm({ flow }: { flow: Flow }) {
  const request = useRequestPasswordReset();
  const [email, setEmail] = useState(flow.email);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const problem = invalid(accountEmailInputSchema, { email });
    if (problem) return setError(problem);
    setError(null);
    request.mutate(email, {
      onSuccess: () => flow.go('reset', email.trim()),
      onError: (err) => setError(messageOf(err)),
    });
  };

  return (
    <Form onSubmit={submit} error={error}>
      <EmailField value={email} onChange={setEmail} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={request.isPending}>
          {m.sendResetCode}
        </Button>
        <Button type="button" variant="ghost" onClick={() => flow.go('sign-in', email)}>
          {m.back}
        </Button>
      </div>
    </Form>
  );
}

function ResetForm({ flow }: { flow: Flow }) {
  const reset = useResetAccountPassword();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const input = { email: flow.email, code, password };
    const problem = invalid(accountResetPasswordInputSchema, input);
    if (problem) return setError(problem);
    setError(null);
    reset.mutate(input, {
      onSettled: () => setPassword(''),
      onSuccess: () => flow.go('sign-in', flow.email, m.passwordChanged),
      onError: (err) => setError(messageOf(err)),
    });
  };

  return (
    <Form onSubmit={submit} error={error}>
      <p className="text-body">{flow.email}</p>
      <CodeField value={code} onChange={setCode} />
      <PasswordField label={m.newPassword} value={password} onChange={setPassword} isNew />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={reset.isPending}>
          {m.resetPassword}
        </Button>
        <Button type="button" variant="ghost" onClick={() => flow.go('sign-in', flow.email)}>
          {m.back}
        </Button>
      </div>
    </Form>
  );
}
