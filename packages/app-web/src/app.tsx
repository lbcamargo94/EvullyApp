import {
  CurrentProfileProvider,
  EvullyClientProvider,
  useAppSettings,
  useRecoveryStatus,
  type EvullyClient,
} from '@evully/app-core';
import { TooltipProvider } from '@evully/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { CatalogContext } from './features/catalog/catalog-link';
import { ProfileCreateScreen } from './features/profiles/profile-create-screen';
import { RecoveryScreen } from './features/recovery/recovery-screen';
import { ProfileEditScreen } from './features/profiles/profile-edit-screen';
import { ProfileSelectScreen } from './features/profiles/profile-select-screen';
import { AppShell } from './features/shell/app-shell';
import { ErrorBoundary } from './features/shell/error-boundary';
import { HealthNoticeScreen } from './features/shell/health-notice-screen';
import { useDocumentTheme } from './features/shell/use-document-theme';
import { HomeScreen } from './features/shell/home-screen';
import { ImportScreen } from './features/imports/import-screen';
import { QuestionnaireScreen } from './features/tracking/questionnaire-screen';

// Screens with charts or many forms load on demand to keep the initial bundle small
// (FRONTEND.md §7).
const WeightScreen = lazy(() =>
  import('./features/weights/weight-screen').then((m) => ({ default: m.WeightScreen })),
);
const SettingsScreen = lazy(() =>
  import('./features/settings/settings-screen').then((m) => ({ default: m.SettingsScreen })),
);
const HabitsScreen = lazy(() =>
  import('./features/habits/habits-screen').then((m) => ({ default: m.HabitsScreen })),
);
const StatsScreen = lazy(() =>
  import('./features/stats/stats-screen').then((m) => ({ default: m.StatsScreen })),
);
const SignalsScreen = lazy(() =>
  import('./features/recommendations/signals-screen').then((m) => ({
    default: m.SignalsScreen,
  })),
);
const SleepScreen = lazy(() =>
  import('./features/sleep/sleep-screen').then((m) => ({ default: m.SleepScreen })),
);
const HealthScreen = lazy(() =>
  import('./features/health/health-screen').then((m) => ({ default: m.HealthScreen })),
);
const CoachScreen = lazy(() =>
  import('./features/coach/coach-screen').then((m) => ({ default: m.CoachScreen })),
);
const CardioScreen = lazy(() =>
  import('./features/cardio/cardio-screen').then((m) => ({ default: m.CardioScreen })),
);
const WorkoutsScreen = lazy(() =>
  import('./features/workouts/workouts-screen').then((m) => ({ default: m.WorkoutsScreen })),
);
const DietScreen = lazy(() =>
  import('./features/nutrition/diet-screen').then((m) => ({ default: m.DietScreen })),
);
const MeasurementScreen = lazy(() =>
  import('./features/measurements/measurement-screen').then((m) => ({
    default: m.MeasurementScreen,
  })),
);

/**
 * Root of the shared screens. Each platform passes its data client and router
 * (HashRouter on Electron, BrowserRouter on the web) — FRONTEND.md §3.4.
 */
export function App({
  client,
  Router,
  Catalog,
}: {
  client: EvullyClient;
  Router: ComponentType<{ children: ReactNode }>;
  /** Development builds pass the component catalog (DESIGN.md §8); releases never do. */
  Catalog?: ComponentType | undefined;
}) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <ErrorBoundary>
      <EvullyClientProvider client={client}>
        <QueryClientProvider client={queryClient}>
          <CurrentProfileProvider>
            <TooltipProvider>
              <CatalogContext value={Catalog !== undefined}>
                <Router>
                  <RecoveryGate>
                    <HealthNoticeGate>
                      <AppRoutes Catalog={Catalog} />
                    </HealthNoticeGate>
                  </RecoveryGate>
                </Router>
              </CatalogContext>
            </TooltipProvider>
          </CurrentProfileProvider>
        </QueryClientProvider>
      </EvullyClientProvider>
    </ErrorBoundary>
  );
}

/** A damaged database replaces the whole app with the recovery screen (README §14.2.1). */
function RecoveryGate({ children }: { children: ReactNode }) {
  const { damaged } = useRecoveryStatus();
  if (damaged === undefined) return null;
  return damaged ? <RecoveryScreen /> : children;
}

function HealthNoticeGate({ children }: { children: ReactNode }) {
  const { data: settings } = useAppSettings();
  useDocumentTheme(settings?.theme);
  if (!settings) return null;
  return settings.healthNoticeAcceptedAt ? children : <HealthNoticeScreen />;
}

function AppRoutes({ Catalog }: { Catalog?: ComponentType | undefined }) {
  return (
    <Routes>
      {Catalog && (
        <Route
          path="/dev/catalog"
          element={
            <Suspense fallback={null}>
              <Catalog />
            </Suspense>
          }
        />
      )}
      <Route path="/profiles" element={<ProfileSelectScreen />} />
      <Route path="/profiles/new" element={<ProfileCreateScreen />} />
      <Route path="/onboarding" element={<QuestionnaireScreen />} />
      <Route path="/app" element={<AppShell />}>
        <Route index element={<HomeScreen />} />
        <Route
          path="weight"
          element={
            <Suspense fallback={null}>
              <WeightScreen />
            </Suspense>
          }
        />
        <Route
          path="measurements"
          element={
            <Suspense fallback={null}>
              <MeasurementScreen />
            </Suspense>
          }
        />
        <Route
          path="diet"
          element={
            <Suspense fallback={null}>
              <DietScreen />
            </Suspense>
          }
        />
        <Route path="foods" element={<Navigate to="/app/diet?tab=foods" replace />} />
        <Route
          path="habits"
          element={
            <Suspense fallback={null}>
              <HabitsScreen />
            </Suspense>
          }
        />
        <Route
          path="cardio"
          element={
            <Suspense fallback={null}>
              <CardioScreen />
            </Suspense>
          }
        />
        <Route
          path="stats"
          element={
            <Suspense fallback={null}>
              <StatsScreen />
            </Suspense>
          }
        />
        <Route
          path="sleep"
          element={
            <Suspense fallback={null}>
              <SleepScreen />
            </Suspense>
          }
        />
        <Route
          path="health"
          element={
            <Suspense fallback={null}>
              <HealthScreen />
            </Suspense>
          }
        />
        <Route
          path="coach"
          element={
            <Suspense fallback={null}>
              <CoachScreen />
            </Suspense>
          }
        />
        <Route
          path="workouts"
          element={
            <Suspense fallback={null}>
              <WorkoutsScreen />
            </Suspense>
          }
        />
        <Route
          path="signals"
          element={
            <Suspense fallback={null}>
              <SignalsScreen />
            </Suspense>
          }
        />
        <Route path="import/:kind" element={<ImportScreen />} />
        <Route
          path="settings"
          element={
            <Suspense fallback={null}>
              <SettingsScreen />
            </Suspense>
          }
        />
        <Route path="profile" element={<ProfileEditScreen />} />
      </Route>
      <Route path="*" element={<Navigate to="/profiles" replace />} />
    </Routes>
  );
}
