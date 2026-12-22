import { useCreateProfile, useCurrentProfile, useProfiles } from '@evully/app-core';
import { Card, ScreenHeader, WelcomeIllustration } from '@evully/ui';
import { useNavigate } from 'react-router';
import { Logo } from '../shell/logo';
import { DownloadProfileButton } from './download-profile-button';
import { ImportProfileButton } from './import-profile-button';
import { profileMessages as m, transferMessages } from './messages.pt-BR';
import { ProfileForm, emptyProfile } from './profile-form';

export function ProfileCreateScreen() {
  const create = useCreateProfile();
  const { data: profiles } = useProfiles();
  const { select } = useCurrentProfile();
  const navigate = useNavigate();
  const hasProfiles = (profiles?.length ?? 0) > 0;

  return (
    <main className="flex min-h-screen justify-center bg-background px-4 py-10 text-text">
      <div className="flex w-full max-w-2xl flex-col gap-5">
        <Logo />
        <Card className="gap-6 p-8">
          <WelcomeIllustration className="-my-2 w-40" />
          <ScreenHeader title={m.createTitle} description={m.createSubtitle} />
          <ProfileForm
            defaultValues={emptyProfile}
            submitLabel={m.create}
            onSubmit={async (values) => {
              const profile = await create.mutateAsync(values);
              select(profile.id);
              await navigate('/onboarding', { replace: true });
            }}
            {...(hasProfiles && { onCancel: () => void navigate('/profiles') })}
          />
        </Card>
        {!hasProfiles && (
          <div className="flex flex-wrap items-center gap-3 text-caption text-text-muted">
            <span>{transferMessages.otherComputer}</span>
            <ImportProfileButton
              variant="ghost"
              onImported={() => void navigate('/profiles', { replace: true })}
            />
            <DownloadProfileButton
              onDownloaded={(profileId) => {
                select(profileId);
                void navigate('/app', { replace: true });
              }}
            />
          </div>
        )}
      </div>
    </main>
  );
}
