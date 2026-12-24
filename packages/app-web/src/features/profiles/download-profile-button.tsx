import {
  errorCode,
  useAccountProfiles,
  useAccountProfilesWithGoogle,
  useAccountsAvailable,
  useDownloadProfile,
  useDownloadProfileWithGoogle,
  useGoogleAvailable,
} from '@evully/app-core';
import { accountSignInInputSchema, type AccountRemoteProfile } from '@evully/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Field,
  Input,
} from '@evully/ui';
import { useState, type FormEvent } from 'react';
import { accountMessages } from '../settings/messages.pt-BR';
import { downloadMessages as m } from './messages.pt-BR';

function messageOf(error: unknown): string {
  return accountMessages.errors[errorCode(error) ?? ''] ?? accountMessages.genericError;
}

/**
 * "Baixar perfil da conta" (BACKEND.md §7.2): signs in, lists the account's
 * profiles that are not on this computer and downloads one with all its
 * synced records. Shown only where accounts exist. The password lives in
 * this dialog while it is open and goes to main with each request; with
 * Google, main keeps the session of the listing for the download.
 */
export function DownloadProfileButton({
  onDownloaded,
}: {
  onDownloaded: (profileId: string) => void;
}) {
  const available = useAccountsAvailable();
  const googleAvailable = useGoogleAvailable();
  const list = useAccountProfiles();
  const listGoogle = useAccountProfilesWithGoogle();
  const download = useDownloadProfile();
  const downloadGoogle = useDownloadProfileWithGoogle();
  const [viaGoogle, setViaGoogle] = useState(false);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<AccountRemoteProfile[] | null>(null);
  if (!available) return null;

  const reset = (next: boolean) => {
    setOpen(next);
    if (next) return;
    setPassword('');
    setProfiles(null);
    setViaGoogle(false);
    setError(null);
  };
  const downloading = download.isPending || downloadGoogle.isPending;

  const search = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = accountSignInInputSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? accountMessages.genericError);
      return;
    }
    setError(null);
    try {
      setProfiles(await list.mutateAsync(parsed.data));
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const searchWithGoogle = async () => {
    setError(null);
    try {
      setProfiles(await listGoogle.mutateAsync());
      setViaGoogle(true);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const fetchProfile = async (profileId: string) => {
    setError(null);
    try {
      if (viaGoogle) await downloadGoogle.mutateAsync(profileId);
      else await download.mutateAsync({ profileId, email, password });
      reset(false);
      onDownloaded(profileId);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  return (
    <>
      <Button type="button" variant="ghost" onClick={() => reset(true)}>
        {m.open}
      </Button>
      <Dialog open={open} onOpenChange={reset}>
        <DialogContent>
          <DialogTitle>{m.title}</DialogTitle>
          <DialogDescription>{profiles ? m.choose : m.description}</DialogDescription>
          {profiles === null ? (
            <form onSubmit={(e) => void search(e)} className="flex flex-col gap-3" noValidate>
              <Field id="download-email" label={accountMessages.email}>
                <Input
                  id="download-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field id="download-password" label={accountMessages.password}>
                <Input
                  id="download-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => reset(false)}>
                  {accountMessages.cancel}
                </Button>
                <Button type="submit" disabled={list.isPending || listGoogle.isPending}>
                  {list.isPending ? m.searching : m.search}
                </Button>
              </div>
              {googleAvailable && (
                <div className="flex justify-end border-t border-border pt-3">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={list.isPending || listGoogle.isPending}
                    onClick={() => void searchWithGoogle()}
                  >
                    {listGoogle.isPending ? m.googleWaiting : m.searchGoogle}
                  </Button>
                </div>
              )}
            </form>
          ) : (
            <div className="flex flex-col gap-3">
              {profiles.length === 0 && <p className="text-body text-text-muted">{m.none}</p>}
              <ul className="flex flex-col gap-2">
                {profiles.map((profile) => (
                  <li
                    key={profile.profileId}
                    className="flex items-center justify-between gap-3 rounded-md border border-border px-4 py-3"
                  >
                    <span className="font-medium">{profile.name}</span>
                    <Button
                      type="button"
                      disabled={downloading}
                      onClick={() => void fetchProfile(profile.profileId)}
                    >
                      {downloading ? m.downloading : m.download}
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <Button type="button" variant="secondary" onClick={() => reset(false)}>
                  {m.close}
                </Button>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="text-body text-danger">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
