import { useCoachSettings, useCurrentProfile } from '@evully/app-core';
import { ScreenHeader, Tabs, TabsContent, TabsList, TabsTrigger } from '@evully/ui';
import { useSearchParams } from 'react-router';
import { AboutSection } from './about-section';
import { BackupSection } from './backup-section';
import { CoachSection } from './coach-section';
import { GeneralSection } from './general-section';
import { HealthSection } from './health-section';
import { settingsMessages as m } from './messages.pt-BR';
import { NutritionPreferencesSection } from './nutrition-preferences-section';
import { NutritionTargetsSection } from './nutrition-targets-section';
import { ProfileSection } from './profile-section';
import { WorkoutPreferencesSection } from './workout-preferences-section';
import { ProjectSection } from './project-section';
import { RecommendationsSection } from './recommendations-section';
import { RemindersSection } from './reminders-section';
import { TrackingSection } from './tracking-section';

const TABS = [
  'tracking',
  'project',
  'nutrition',
  'workouts',
  'signals',
  'reminders',
  'health',
  'coach',
  'profile',
  'general',
  'about',
] as const;
type Tab = (typeof TABS)[number];

/** The visible tabs and the one in the URL; an unknown or hidden tab opens the first. */
function useSettingsTab(profileId: string | null) {
  const coachAvailable = useCoachSettings(profileId).data?.available === true;
  const tabs = TABS.filter((t) => t !== 'coach' || coachAvailable);
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: Tab = tabs.find((t) => t === requested) ?? 'tracking';
  return { tabs, tab, setParams };
}

/**
 * Settings (README §8.7). The tab lives in the URL so links can open one
 * (`?tab=general`). The Coach tab exists only while the Coach is offered
 * (README §21.5).
 */
export function SettingsScreen() {
  const { profileId } = useCurrentProfile();
  const { tabs, tab, setParams } = useSettingsTab(profileId);
  const coachAvailable = tabs.includes('coach');

  return (
    <>
      <ScreenHeader title={m.title} />
      <Tabs
        value={tab}
        onValueChange={(value) => setParams({ tab: value }, { replace: true })}
        className="flex flex-col gap-6"
      >
        <TabsList aria-label={m.title}>
          {tabs.map((t) => (
            <TabsTrigger key={t} value={t}>
              {m.tabs[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="tracking">
          {profileId && <TrackingSection profileId={profileId} />}
        </TabsContent>
        <TabsContent value="project">
          {profileId && <ProjectSection profileId={profileId} />}
        </TabsContent>
        <TabsContent value="nutrition">
          {profileId && <NutritionTargetsSection profileId={profileId} />}
          {profileId && <NutritionPreferencesSection profileId={profileId} />}
        </TabsContent>
        <TabsContent value="workouts">
          {profileId && <WorkoutPreferencesSection profileId={profileId} />}
        </TabsContent>
        <TabsContent value="signals">
          {profileId && <RecommendationsSection profileId={profileId} />}
        </TabsContent>
        <TabsContent value="reminders">
          {profileId && <RemindersSection profileId={profileId} />}
        </TabsContent>
        <TabsContent value="health">
          {profileId && <HealthSection profileId={profileId} />}
        </TabsContent>
        {coachAvailable && (
          <TabsContent value="coach">
            {profileId && <CoachSection profileId={profileId} />}
          </TabsContent>
        )}
        <TabsContent value="profile">
          {profileId && <ProfileSection profileId={profileId} />}
        </TabsContent>
        <TabsContent value="general">
          <GeneralSection />
          <BackupSection />
        </TabsContent>
        <TabsContent value="about">
          <AboutSection />
        </TabsContent>
      </Tabs>
    </>
  );
}
