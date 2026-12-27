import { DarkTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useFonts } from 'expo-font';

import AppTabs from '@/components/app-tabs';
import { ErrorBoundary } from '@/components/error-boundary';
import { OnboardingScreen } from '@/components/onboarding/onboarding-screen';
import { ToastHost } from '@/components/ui/toast-host';
import { ModulesProvider } from '@/contexts/modules-context';
import { getOnboardingComplete } from '@/storage/repositories/onboarding';
import { startStepTracking, stopStepTracking } from '@/services/steps';
import { applyReminders, scheduleSmartNudges, setupNotifications } from '@/services/notifications';
import { getReminderPrefs } from '@/storage/repositories/reminders';
import { getStreak } from '@/services/streak';
import { getTodayMeals } from '@/storage/repositories/meals';
import { getNourishSettings } from '@/storage/repositories/nourish-settings';
import { getAllSessions } from '@/storage/repositories/workout-sessions';
import { addDaysToKey, getTodayKey } from '@/utils/date';
import { initCrashReporting } from '@/services/crash-reporting';
import { Q } from '@/constants/quiet';

SplashScreen.preventAutoHideAsync();

const QuietNavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: Q.color.bg,
    card: Q.color.bg,
    text: Q.color.ink,
    border: Q.color.line,
    primary: Q.accent.brass,
  },
};

export default function TabLayout() {
  const [onboardingComplete, setOnboardingComplete] = useState<boolean | undefined>(undefined);

  const [fontsLoaded, fontError] = useFonts({
    'FunnelDisplay-Regular': require('../../assets/fonts/FunnelDisplay-Regular.ttf'),
    'FunnelDisplay-Medium': require('../../assets/fonts/FunnelDisplay-Medium.ttf'),
    'FunnelDisplay-SemiBold': require('../../assets/fonts/FunnelDisplay-SemiBold.ttf'),
    'FunnelSans-Regular': require('../../assets/fonts/FunnelSans-Regular.ttf'),
    'FunnelSans-Medium': require('../../assets/fonts/FunnelSans-Medium.ttf'),
    'FunnelSans-SemiBold': require('../../assets/fonts/FunnelSans-SemiBold.ttf'),
  });

  useEffect(() => {
    void startStepTracking();
    return () => stopStepTracking();
  }, []);

  // Restore scheduled reminders on every launch (idempotent re-apply).
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        await setupNotifications();
        const prefs = await getReminderPrefs();
        if (!cancelled) {
          await applyReminders(prefs);
          // Best-effort deterministic smart nudges (max 2/day, quiet hours respected)
          const today = getTodayKey();
          const weekAgo = addDaysToKey(today, -6);
          const [streak, meals, nSettings, sessions] = await Promise.all([
            getStreak().catch(() => ({ days: 0, todayActive: false })),
            getTodayMeals().catch(() => []),
            getNourishSettings().catch(() => null),
            getAllSessions().catch(() => []),
          ]);
          const workoutsLast7Days = sessions.filter(
            (s) => Boolean(s.endedAt) && s.date && s.date >= weekAgo && s.date <= today,
          ).length;
          const proteinEatenG = meals.reduce((sum, m) => sum + (m.protein ?? 0), 0);
          await scheduleSmartNudges({
            hour: new Date().getHours(),
            proteinEatenG,
            proteinTargetG: nSettings?.protein ?? 0,
            mealsLoggedToday: meals.length,
            workoutsLast7Days,
            plannedWorkoutsPerWeek: 4,
            daysSinceLastWeighIn: null,
            streakDays: streak.days,
            todayActive: streak.todayActive,
          });
        }
      } catch {
        // Notifications are best-effort; never block app startup.
        if (__DEV__) console.warn("Failed to restore reminders");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    getOnboardingComplete().then((complete) => {
      setOnboardingComplete(complete);
    });
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && onboardingComplete !== undefined) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, onboardingComplete]);

  useEffect(() => {
    void initCrashReporting();
  }, []);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <ErrorBoundary>
      <ThemeProvider value={QuietNavTheme}>
        <StatusBar style="light" />
        <ToastHost />
        {onboardingComplete === false && (
          <OnboardingScreen onDone={() => setOnboardingComplete(true)} />
        )}
        {onboardingComplete === true && (
          <ModulesProvider>
            <AppTabs />
          </ModulesProvider>
        )}
      </ThemeProvider>
    </ErrorBoundary>
  );
}
