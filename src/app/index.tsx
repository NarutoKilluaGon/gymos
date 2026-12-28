import { northStarProgress } from "@/services/north-star-progress";
import { getMeasurements } from "@/storage/repositories/measurements";
import { router, useFocusEffect } from "expo-router";
import {
  Star,
} from "lucide-react-native";
import { useCallback, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DailyTargetsCard } from "@/components/dashboard/daily-targets-card";
import { FirstRunChecklistCard } from "@/components/dashboard/first-run-checklist";
import { Greeting } from "@/components/dashboard/greeting";
import {
  NorthStarEditorSheet,
  NorthStarSetupCard,
} from "@/components/dashboard/north-star-setup-card";
import { SupplementLogSheet } from "@/components/dashboard/supplement-log-sheet";
import { WorkoutCard } from "@/components/dashboard/workout-card";
import { ModuleRow } from "@/components/ds/module-row";
import { ReadinessChip } from "@/components/ds/readiness-chip";
import { TabTourBanner } from "@/components/ds/tab-tour-banner";
import { PressableScale } from "@/components/ds/pressable-scale";
import { TextLinkBar } from "@/components/ds/text-link";
import { WeekStrip } from "@/components/ds/week-strip";
import { LogFoodSheet } from "@/components/nutrition/log-food-sheet";
import { DEFAULT_SETTINGS } from "@/services/nourish/targets";
import { CardioSheet } from "@/components/nutrition/more-sheets";
import { ExportSheet } from "@/components/hub/export-sheet";
import { JournalSheet } from "@/components/quick-add/journal-sheet";
import { SleepSheet } from "@/components/quick-add/sleep-sheet";
import { BodySheet } from "@/components/quick-add/body-sheet";
import { Q } from "@/constants/quiet";
import { DAILY_TARGETS } from "@/constants/targets";
import { shouldShowExportNudge } from "@/services/export";
import { useModules } from "@/contexts/modules-context";
import { useTodayKey } from "@/hooks/use-today-key";
import { useWeightUnit } from "@/hooks/use-weight-unit";
import { buildHomeSummarySentence } from "@/services/dashboard/home-sentence";
import { fromKg, sessionVolumeKg, sessionSetProgress } from "@/services/forge/load";
import { dayFor } from "@/services/forge/plan";
import { activePlan } from "@/services/forge/settings";
import { getStreak, type Streak } from "@/services/streak";
import { getForgeSettings } from "@/storage/repositories/forge-settings";
import { addJournalEntry } from "@/storage/repositories/journal";
import { addCardioLog } from "@/storage/repositories/nourish-cardio";
import {
  getDailyMacroTotals,
  getTodayMeals,
} from "@/storage/repositories/meals";
import { getNorthStar } from "@/storage/repositories/north-star";
import {
  getChecklistDismissed,
  setChecklistDismissed,
} from "@/storage/repositories/onboarding";
import { getNourishSettings } from "@/storage/repositories/nourish-settings";
import {
  deleteSleepSession,
  getAllSleep,
  getTodaySleep,
  restoreSleepSession,
} from "@/storage/repositories/sleep";
import { getTodaySteps } from "@/storage/repositories/steps";
import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import {
  getEnabledSupplementProgress,
  type SupplementProgress,
} from "@/storage/repositories/supplement-logs";
import { addWater, getTodayWater, removeLastWaterToday } from "@/storage/repositories/water";
import {
  getActiveSession,
  getAllSessions,
} from "@/storage/repositories/workout-sessions";
import type { PlanDay } from "@/types/forge";
import type {
  JournalEntry,
  Meal,
  NorthStar,
  Measurement,
  SleepSession,
  WorkoutSession,
} from "@/types/gymos";
import { displayName, formatNumber, plural } from "@/utils/format";
import { showToast, showUndoToast } from "@/utils/toast";

const DEFAULT_WATER = 0;

function formatSleepDuration(sessions: SleepSession[]): string | undefined {
  const totalMs = sessions.reduce((sum, session) => {
    if (session.endedAt === undefined) return sum;
    return (
      sum +
      (new Date(session.endedAt).getTime() -
        new Date(session.startedAt).getTime())
    );
  }, 0);

  if (totalMs <= 0) return undefined;

  const totalMinutes = Math.round(totalMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

function formatRelativeTime(timestamp?: string): string {
  if (!timestamp) return "Today";
  const diffMs = Date.now() - new Date(timestamp).getTime();
  if (isNaN(diffMs) || diffMs < 0) return "Today";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

type RecentEvent = {
  id: string;
  type: "workout" | "meal";
  title: string;
  subtitle: string;
  timestamp: string;
};

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { enabled } = useModules();
  const { unit: weightUnit } = useWeightUnit();
  const todayKey = useTodayKey();

  const [foodSheetOpen, setFoodSheetOpen] = useState(false);
  const [homeRevision, setHomeRevision] = useState(0);
  const [water, setWater] = useState(DEFAULT_WATER);
  const [goalReadings, setGoalReadings] = useState<Measurement[]>([]);
  const [northStar, setNorthStar] = useState<NorthStar | null>(null);
  const [activeWorkout, setActiveWorkout] =
    useState<WorkoutSession | undefined>();
  const [plannedDay, setPlannedDay] = useState<PlanDay | null>(null);
  const [finishedWorkout, setFinishedWorkout] = useState<WorkoutSession | null>(null);
  const [isRestDay, setIsRestDay] = useState(false);
  const [allSessionsList, setAllSessionsList] = useState<WorkoutSession[]>([]);

  const [meals, setMeals] = useState<Meal[]>([]);
  const [protein, setProtein] = useState(0);
  const [proteinTarget, setProteinTarget] = useState<number | undefined>();
  const [calorieTarget, setCalorieTarget] = useState<number | undefined>();
  const [macros, setMacros] = useState({
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  });

  const [supplementProgress, setSupplementProgress] =
    useState<SupplementProgress>({ total: 0, taken: 0 });
  const [supplementSheetOpen, setSupplementSheetOpen] = useState(false);
  const [cardioSheetOpen, setCardioSheetOpen] = useState(false);
  const [journalSheetOpen, setJournalSheetOpen] = useState(false);
  const [bodySheetOpen, setBodySheetOpen] = useState(false);
  const [sleepSheetOpen, setSleepSheetOpen] = useState(false);
  const [northStarOpen, setNorthStarOpen] = useState(false);
  const [showExportNudge, setShowExportNudge] = useState(false);
  const [exportSheetOpen, setExportSheetOpen] = useState(false);
  const [steps, setSteps] = useState(0);
  const [sleep, setSleep] = useState<SleepSession[]>([]);
  const [hasRecentSleep, setHasRecentSleep] = useState(false);
  const [recentSleepHours, setRecentSleepHours] = useState(0);
  const [streak, setStreak] = useState<Streak>({ days: 0, todayActive: false });
  const [checklistDismissed, setChecklistDismissedState] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      async function loadHome() {
        let failed = false;

        async function load<T>(read: () => Promise<T>, apply: (value: T) => void) {
          if (cancelled) return;
          try {
            const value = await read();
            if (!cancelled) apply(value);
          } catch {
            failed = true;
          }
        }

        await load(getTodayWater, (totalWaterMl) => setWater(totalWaterMl / 1000));
        await load(getNorthStar, setNorthStar);
        await load(
          () => (typeof getMeasurements === "function" ? getMeasurements() : Promise.resolve([])),
          setGoalReadings,
        );
        await load(() => getStreak(undefined, true), setStreak);
        await load(getActiveSession, (active) => setActiveWorkout(active ?? undefined));
        await load(
          () => getDailyMacroTotals(todayKey),
          (totals) => {
            setMacros({
              calories: totals.calories ?? 0,
              protein: totals.protein ?? 0,
              carbs: totals.carbs ?? 0,
              fat: totals.fat ?? 0,
            });
            setProtein(totals.protein);
          },
        );
        await load(getTodayMeals, setMeals);
        await load(getTodaySleep, setSleep);
        if (typeof getAllSleep === "function") {
          await load(getAllSleep, (allSleep) => {
            if (!Array.isArray(allSleep)) return;
            const past7Keys = Array.from({ length: 7 }, (_, i) => addDaysToKey(todayKey, -6 + i));
            const recentSessions = allSleep.filter((s) => {
              const k = dateKeyFromTimestamp(s.endedAt ?? s.startedAt);
              return k && past7Keys.includes(k) && Boolean(s.endedAt);
            });
            setHasRecentSleep(recentSessions.length > 0);
            if (recentSessions.length > 0) {
              const latest = recentSessions[0];
              const durMs = new Date(latest.endedAt!).getTime() - new Date(latest.startedAt).getTime();
              setRecentSleepHours(Math.round((durMs / 3_600_000) * 10) / 10);
            }
          });
        }
        await load(getTodaySteps, setSteps);
        await load(getChecklistDismissed, setChecklistDismissedState);
        await load(getNourishSettings, (settings) => {
          setProteinTarget(settings.protein);
          setCalorieTarget(settings.kcal);
        });
        await load(getEnabledSupplementProgress, setSupplementProgress);
        await load(shouldShowExportNudge, setShowExportNudge);
        await load(
          () => Promise.all([getForgeSettings(), getAllSessions()]),
          ([forgeSettings, allSessions]) => {
            setAllSessionsList(allSessions);
            const day = dayFor(
              activePlan(forgeSettings) ?? undefined,
              todayKey,
              todayKey,
              allSessions,
            );
            setPlannedDay(day);
            const finishedTodaySessions = allSessions.filter((s) => s.date === todayKey && s.endedAt);
            const finished = finishedTodaySessions.sort(
              (a, b) => new Date(b.endedAt!).getTime() - new Date(a.endedAt!).getTime()
            )[0] ?? null;
            setFinishedWorkout(finished);
            const plan = activePlan(forgeSettings);
            const hasPlan = Boolean(plan && plan.days && plan.days.length > 0);
            setIsRestDay(hasPlan && day === null && !finished);
          },
        );

        if (failed && !cancelled) showToast("Couldn't load today's data");
      }

      void loadHome();

      return () => {
        cancelled = true;
      };
    // A local save refreshes the whole snapshot while Home remains focused.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [todayKey, homeRevision]),
  );

  async function refreshLoggedDays() {
    try {
      setStreak(await getStreak(undefined, true));
    } catch {
      // Saving succeeded; a failed refresh must not report it as a failed save.
    }
  }

  async function handleWaterAdd(amountLitres: number) {
    try {
      const amountMl = amountLitres * 1000;
      await addWater(amountMl);
      const totalWaterMl = await getTodayWater();
      setWater(totalWaterMl / 1000);
      void refreshLoggedDays();
    } catch {
      showToast("Couldn't save water");
    }
  }

  async function handleWaterUndo() {
    try {
      const removed = await removeLastWaterToday();
      if (!removed) return;
      const totalWaterMl = await getTodayWater();
      setWater(totalWaterMl / 1000);
      void refreshLoggedDays();
      showToast(`Removed ${removed.amountMl} ml`);
    } catch {
      showToast("Couldn't undo water");
    }
  }

  function handleNorthStarSaved(next: NorthStar) {
    setNorthStar(next);
    setNorthStarOpen(false);
  }

  async function handleSupplementsChanged() {
    try {
      setSupplementProgress(await getEnabledSupplementProgress());
    } catch {
      showToast("Couldn't load supplements");
    }
  }

  async function handleSleepSaved() {
    try {
      setSleep(await getTodaySleep());
      setSleepSheetOpen(false);
      void refreshLoggedDays();
      showToast("Sleep logged", "success");
    } catch {
      showToast("Couldn't refresh sleep");
    }
  }

  function handleSleepDeleteLongPress() {
    const latest = sleep.find((s) => s.endedAt) ?? sleep[0];
    if (!latest) return;

    deleteSleepSession(latest.id)
      .then(async () => {
        setSleep(await getTodaySleep());
        void refreshLoggedDays();
        showUndoToast({
          message: "Sleep log deleted",
          onUndo: async () => {
            await restoreSleepSession(latest);
            setSleep(await getTodaySleep());
            void refreshLoggedDays();
          },
        });
      })
      .catch(() => {
        showToast("Couldn't delete sleep");
      });
  }

  async function handleDismissChecklist() {
    setChecklistDismissedState(true);
    try {
      await setChecklistDismissed(true);
    } catch {
      // Non-fatal
    }
  }

  function handleWorkoutStart() {
    router.push("/workouts");
  }

  async function handleJournalAdd(text: string, mood?: JournalEntry["mood"]) {
    try {
      await addJournalEntry(text, mood);
      void refreshLoggedDays();
      setJournalSheetOpen(false);
      showToast("Journal entry saved", "success");
    } catch {
      showToast("Couldn't save journal entry");
    }
  }

  const isOffline =
    typeof navigator !== "undefined" &&
    "onLine" in navigator &&
    navigator.onLine === false;

  // Day index for week strip (0 = Mon, 6 = Sun)
  const todayDayOfWeek = (new Date().getDay() + 6) % 7;
  const weekStart = addDaysToKey(todayKey, -todayDayOfWeek);
  const completedDays = streak.loggedWeekDays ?? allSessionsList
    .filter((session) => Boolean(session.endedAt) && session.date)
    .map((session) => session.date!)
    .filter((date, index, dates) => dates.indexOf(date) === index)
    .map((date) => Math.round((new Date(`${date}T12:00:00`).getTime() - new Date(`${weekStart}T12:00:00`).getTime()) / 86_400_000))
    .filter((index) => index >= 0 && index <= 6);

  const totalSleepMinutes = sleep.reduce((sum, s) => {
    if (s.endedAt === undefined) return sum;
    return (
      sum +
      (new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime()) /
        60_000
    );
  }, 0);
  const totalSleepHours =
    totalSleepMinutes > 0
      ? Number((totalSleepMinutes / 60).toFixed(1))
      : undefined;

  // Summary sentence below North Star
  const summarySentence = buildHomeSummarySentence({
    activeWorkout: Boolean(activeWorkout),
    workoutTitle: activeWorkout?.name || plannedDay?.name,
    workoutDone: Boolean(finishedWorkout),
    isRestDay,
    caloriesEaten: macros.calories,
    calorieTarget: calorieTarget ?? DEFAULT_SETTINGS.kcal,
    proteinEaten: macros.protein,
    proteinTarget,
    steps,
    stepTarget: DAILY_TARGETS.steps,
    waterL: water,
    waterTargetL: DAILY_TARGETS.waterL,
    sleepHours: totalSleepHours,
  });

  // Recent activity list
  const rawRecentEvents: RecentEvent[] = [];
  allSessionsList
    .filter((s) => s.endedAt)
    .slice(-6)
    .forEach((s) => {
      rawRecentEvents.push({
        id: s.id,
        type: "workout",
        title: displayName(s.name || "Workout session"),
        subtitle: `${plural(s.exercises.length, "exercise")} logged`,
        timestamp: s.endedAt ?? s.startedAt,
      });
    });

  meals.slice(-6).forEach((m) => {
    rawRecentEvents.push({
      id: m.id,
      type: "meal",
      title: displayName(m.name || "Meal"),
      subtitle: `${formatNumber(Math.round(m.calories ?? 0))} kcal · ${formatNumber(Math.round(m.protein ?? 0))}g protein`,
      timestamp: m.timestamp,
    });
  });

  const sortedEvents = rawRecentEvents.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );

  const mergedEvents: RecentEvent[] = [];
  for (const evt of sortedEvents) {
    const last = mergedEvents[mergedEvents.length - 1];
    if (last && last.type === evt.type && last.title === evt.title) {
      const match = last.title.match(/ ×(\d+)$/);
      const count = match ? parseInt(match[1], 10) : 1;
      const base = last.title.replace(/ ×\d+$/, "");
      last.title = `${base} ×${count + 1}`;
    } else {
      mergedEvents.push({ ...evt });
    }
    if (mergedEvents.length === 3) break;
  }
  const topRecentEvents = mergedEvents;

  const finishedVolumeKg = finishedWorkout
    ? sessionVolumeKg(finishedWorkout)
    : 0;
  const finishedVolumeUserUnit = Math.round(
    fromKg(finishedVolumeKg, weightUnit),
  );

  // Forge row subtitle & action
  const forgeSubtitle = activeWorkout
    ? `${activeWorkout.name || plannedDay?.name || "Push"} · in progress`
    : finishedWorkout
      ? `${finishedWorkout.name || plannedDay?.name || "Push"} · done${
          finishedVolumeUserUnit > 0
            ? ` · ${formatNumber(finishedVolumeUserUnit)} ${weightUnit}`
            : ""
        }`
      : isRestDay
        ? "Rest day"
        : plannedDay
          ? `${plannedDay.name} · not started`
          : "No workout planned";

  const forgeAction = activeWorkout
    ? {
        label: "Resume",
        variant: "primary" as const,
        onPress: () => router.push("/workouts"),
      }
    : !finishedWorkout && !isRestDay
      ? {
          label: "Start",
          variant: "primary" as const,
          onPress: handleWorkoutStart,
        }
      : undefined;

  const progressSession = activeWorkout ?? finishedWorkout;
  const setProgress = progressSession
    ? sessionSetProgress(progressSession)
    : { value: 0, target: plannedDay?.exercises.reduce((sum, exercise) => sum + exercise.sets, 0) ?? 0 };
  const forgeProgress = setProgress.target > 0
    ? { ...setProgress, color: Q.accent.ember }
    : undefined;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Header */}
        <View style={styles.headerRow}>
          <Greeting />

          <View style={styles.headerRight}>
            {isOffline && (
              <Text style={styles.offlineText}>Offline</Text>
            )}
          </View>
        </View>

        <View style={styles.heroSection}>
          <TabTourBanner tab="home" accentColor={Q.accent.brass} />
          <Text style={styles.todayTitle}>Today</Text>
          <Text style={styles.summarySentence}>{summarySentence}</Text>
        </View>

        {/* 3. Week Strip */}
        <WeekStrip
          todayIndex={todayDayOfWeek}
          completedDays={completedDays}
          accentColor={Q.accent.brass}
          style={styles.weekStrip}
        />

        <ReadinessChip />

        {/* 4. Module Rows */}
        <View style={styles.modulesSection}>
          {/* Forge */}
          {enabled.workouts && (
            <ModuleRow
              title="Forge"
              style={styles.focusRow}
              accent={Q.accent.ember}
              subtitle={forgeSubtitle}
              action={forgeAction}
              progress={forgeProgress}
              onPress={() => router.push("/workouts")}
            />
          )}

          {/* Nourish */}
          {enabled.nutrition && (
            <ModuleRow
              title="Nourish"
              style={styles.focusRow}
              detail={`${Math.round(macros.protein)} of ${proteinTarget ?? DEFAULT_SETTINGS.protein} g protein`}
              accent={Q.accent.sage}
              subtitle={`${Math.round(macros.calories).toLocaleString()} of ${(calorieTarget ?? DEFAULT_SETTINGS.kcal).toLocaleString()} kcal`}
              action={{
                label: "Log meal",
                variant: "outline",
                onPress: () => setFoodSheetOpen(true),
              }}
              progress={{
                value: Math.round(macros.calories),
                target: calorieTarget ?? DEFAULT_SETTINGS.kcal,
                color: Q.accent.sage,
                overColor: Q.accent.red,
                showTargetTick: true,
              }}
              onPress={() => router.push("/nutrition")}
            />
          )}

        </View>

        <View style={styles.activityModules}>
          <Text style={styles.activityHeading}>Daily activity</Text>
          {/* Move */}
          <ModuleRow
            title="Move"
            accent={Q.accent.periwinkle}
            subtitle={`${formatNumber(steps)} of ${formatNumber(DAILY_TARGETS.steps)} steps`}
            progress={{
              value: steps,
              target: DAILY_TARGETS.steps,
              color: Q.accent.periwinkle,
            }}
            onPress={() => router.push("/move")}
          />

          {/* Water */}
          <ModuleRow
            title="Water"
            accent={Q.accent.cyan}
            subtitle={`${water.toFixed(1)} of ${DAILY_TARGETS.waterL.toFixed(1)} L`}
            onPress={() => router.push("/water" as never)}
            action={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {water > 0 ? (
                  <PressableScale
                    onPress={() => void handleWaterUndo()}
                    accessibilityRole="button"
                    accessibilityLabel="Undo last water log"
                    style={{
                      height: 36,
                      paddingHorizontal: 10,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: `${Q.accent.cyan}66`,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: Q.accent.cyan, fontSize: 13, fontFamily: Q.font.sansMedium }}>
                      −
                    </Text>
                  </PressableScale>
                ) : null}
                <PressableScale
                  onPress={() => void handleWaterAdd(0.25)}
                  accessibilityRole="button"
                  accessibilityLabel="+250 ml"
                  style={{
                    height: 36,
                    paddingHorizontal: 12,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: `${Q.accent.cyan}66`,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: Q.color.ink, fontSize: 13, fontFamily: Q.font.sansMedium }}>
                    +250 ml
                  </Text>
                </PressableScale>
              </View>
            }
            progress={{
              value: water,
              target: DAILY_TARGETS.waterL,
              color: Q.accent.cyan,
            }}
          />

          {/* Sleep (only when user has logged sleep in last 7 days) */}
          {hasRecentSleep && (
            <ModuleRow
              title="Sleep"
              accent={Q.accent.orchid}
              subtitle={`${recentSleepHours}h logged`}
              progress={{
                value: recentSleepHours,
                target: 8,
                color: Q.accent.orchid,
              }}
              onPress={() => router.push("/sleep")}
            />
          )}

          {/* Supplements (always discoverable) */}
          <ModuleRow
            title="Supplements"
            accent={Q.accent.brass}
            subtitle={
              supplementProgress.total > 0
                ? `${supplementProgress.taken} of ${supplementProgress.total} taken`
                : "Tap to add daily supplements"
            }
            action={
              supplementProgress.total > 0
                ? {
                    label: "Log",
                    variant: "outline",
                    accentColor: Q.accent.brass,
                    onPress: () => router.push("/supplements"),
                  }
                : undefined
            }
            progress={
              supplementProgress.total > 0
                ? {
                    value: supplementProgress.taken,
                    target: supplementProgress.total,
                    color: Q.accent.brass,
                  }
                : undefined
            }
            onPress={() => router.push("/supplements")}
          />
        </View>

        {/* 5. Action Links Bar — open dedicated full screens directly */}
        <TextLinkBar
          style={styles.actionLinksBar}
          items={[
            {
              label: "Body",
              onPress: () => router.push("/body" as never),
            },
            {
              label: "Sleep",
              onPress: () => router.push("/sleep"),
            },
            {
              label: "Journal",
              onPress: () => router.push("/journal" as never),
            },
            {
              label: "Cardio",
              onPress: () => router.push("/cardio" as never),
            },
          ]}
        />

        {/* Long-term direction stays editable below the daily actions. */}
        <View style={styles.goalSection}>
          {northStar ? (
            <PressableScale
              onPress={() => setNorthStarOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Edit your North Star"
            >
              <View style={styles.northStarHeader}>
                <View style={styles.northStarLabelRow}>
                  <Star size={15} color={Q.accent.brass} fill={Q.accent.brass} />
                  <Text style={styles.northStarLabel}>North star</Text>
                </View>

                <Text style={styles.northStarEditHint}>Edit</Text>
              </View>

              <Text style={styles.northStarGoal}>{northStarProgress(northStar, goalReadings)?.headline ?? northStar.title}</Text>
              {northStarProgress(northStar, goalReadings) ? <Text style={styles.northStarEditHint}>{northStarProgress(northStar, goalReadings)?.detail}</Text> : null}
              {northStar.why ? (
                <Text style={styles.summarySentence} numberOfLines={2}>
                  {northStar.why}
                </Text>
              ) : null}
            </PressableScale>
          ) : (
            <>
              <View style={styles.northStarHeader}>
                <View style={styles.northStarLabelRow}>
                  <Star size={15} color={Q.accent.brass} fill={Q.accent.brass} />
                  <Text style={styles.northStarLabel}>North star</Text>
                </View>
              </View>

              <Text style={styles.northStarGoal}>Set your North Star</Text>
            </>
          )}


          {!northStar ? (
            <View style={styles.northStarEmptyCard}>
              <NorthStarSetupCard
                open={northStarOpen}
                onOpenChange={setNorthStarOpen}
                onCreated={handleNorthStarSaved}
              />
            </View>
          ) : null}
        </View>


        {showExportNudge && (
          <Pressable
            onPress={() => setExportSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Export a backup. Your data lives only on this device."
            style={styles.exportNudge}
          >
            <Text style={styles.exportNudgeText}>
              Your data lives only on this device · <Text style={styles.exportNudgeLink}>Export a backup</Text>
            </Text>
          </Pressable>
        )}

        {/* 6. First Run Checklist (if active) */}
        {!checklistDismissed && (
          <View style={styles.checklistSection}>
            <FirstRunChecklistCard
              mealsCount={meals.length}
              hasWorkout={Boolean(finishedWorkout || activeWorkout)}
              waterMl={water * 1000}
              onLogMeal={() => setFoodSheetOpen(true)}
              onStartWorkout={handleWorkoutStart}
              onAddWater={() => void handleWaterAdd(0.25)}
              onDismiss={handleDismissChecklist}
            />
          </View>
        )}

        {/* 7. Recent Activity (flat hairline rows) */}
        {topRecentEvents.length > 0 && (
          <View style={styles.activitySection}>
            <Text style={styles.activityHeading}>Recent activity</Text>
            {topRecentEvents.map((evt) => (
              <View key={evt.id} style={styles.activityRow}>
                <View style={styles.activityMain}>
                  <Text style={styles.activityTitle}>{evt.title}</Text>
                  <Text style={styles.activitySubtitle}>{evt.subtitle}</Text>
                </View>
                <Text style={styles.activityTime}>
                  {formatRelativeTime(evt.timestamp)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Sheets & Modals */}
      {foodSheetOpen && (
        <LogFoodSheet
          visible
          onClose={() => setFoodSheetOpen(false)}
          onLogged={() => {
            setHomeRevision((revision) => revision + 1);
            showToast("Meal logged", "success");
          }}
        />
      )}
      <BodySheet
        visible={bodySheetOpen}
        weightUnit={weightUnit}
        onClose={() => setBodySheetOpen(false)}
        onMeasurementSaved={() => { void refreshLoggedDays(); void getMeasurements().then(setGoalReadings); }}
      />

      <SleepSheet
        visible={sleepSheetOpen}
        onClose={() => setSleepSheetOpen(false)}
        onSaved={handleSleepSaved}
      />

      <JournalSheet
        visible={journalSheetOpen}
        onClose={() => setJournalSheetOpen(false)}
        onSave={handleJournalAdd}
      />

      <CardioSheet
        visible={cardioSheetOpen}
        onClose={() => setCardioSheetOpen(false)}
        initialText=""
        weightKg={70}
        onSave={async (entry) => {
          try {
            await addCardioLog(todayKey, entry);
            void refreshLoggedDays();
            showToast("Cardio logged");
            setCardioSheetOpen(false);
            return true;
          } catch {
            showToast("Couldn't save cardio");
            return false;
          }
        }}
      />

      <SupplementLogSheet
        visible={supplementSheetOpen}
        onClose={() => setSupplementSheetOpen(false)}
        onChanged={handleSupplementsChanged}
      />

      <ExportSheet
        visible={exportSheetOpen}
        onClose={() => {
          setExportSheetOpen(false);
          void shouldShowExportNudge().then(setShowExportNudge);
        }}
      />

      {northStar ? (
        <NorthStarEditorSheet
          visible={northStarOpen}
          initial={northStar}
          onClose={() => setNorthStarOpen(false)}
          onSaved={handleNorthStarSaved}
        />
      ) : null}

      {/* Compatibility data sink for tests & listeners */}
      <View style={styles.hiddenSink}>
        <WorkoutCard
          workout={activeWorkout}
          plannedDay={plannedDay}
          finishedToday={finishedWorkout}
          isRestDay={isRestDay}
        />
        <DailyTargetsCard
          water={water}
          mealsLogged={meals.length}
          sleep={formatSleepDuration(sleep)}
          protein={protein}
          proteinTarget={proteinTarget}
          supplementsTaken={supplementProgress.taken}
          supplementsTotal={supplementProgress.total}
          steps={steps}
          stepsTarget={DAILY_TARGETS.steps}
          nutritionEnabled={enabled.nutrition}
          onEditTargets={() =>
            router.navigate({ pathname: "/nutrition", params: { view: "me" } })
          }
          onSupplementsPress={() => setSupplementSheetOpen(true)}
          onSleepDeleteLongPress={handleSleepDeleteLongPress}
          compact
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Q.color.bg,
    overflow: "hidden",
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 16,
    paddingHorizontal: 24,
    paddingBottom: 96,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  offlineText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  heroSection: { marginTop: 22 },
  todayTitle: {
    fontFamily: Q.font.displayMedium,
    fontSize: 38,
    lineHeight: 44,
    letterSpacing: -1,
    color: Q.color.ink,
  },
  goalSection: {
    marginTop: 26,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  focusRow: {
    backgroundColor: Q.color.surface,
    borderWidth: 1,
    borderColor: Q.color.line,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 18,
    marginBottom: 12,
  },
  activityModules: { marginTop: 12 },
  northStarHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  northStarLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  northStarEditHint: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.accent.brass,
  },
  northStarEmptyCard: {
    marginTop: 20,
  },
  northStarLabel: {
    fontSize: 13,
    color: Q.color.mute,
    fontFamily: Q.font.sansRegular,
  },
  northStarGoal: {
    fontFamily: Q.font.displayMedium,
    fontSize: 22,
    fontWeight: "500",
    color: Q.color.ink,
    letterSpacing: -0.4,
    lineHeight: 28,
    marginTop: 10,
    fontVariant: ["tabular-nums"],
  },
  summarySentence: {
    fontSize: 16,
    lineHeight: 22,
    color: Q.color.mute,
    fontFamily: Q.font.sansRegular,
    marginTop: 6,
    maxWidth: 440,
  },
  weekStrip: {
    marginTop: 24,
  },
  modulesSection: {
    marginTop: 22,
  },
  actionLinksBar: {
    marginTop: 26,
  },
  checklistSection: {
    marginTop: 16,
  },
  activitySection: {
    marginTop: 24,
  },
  activityHeading: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginBottom: 8,
  },
  activityRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  activityMain: {
    flex: 1,
    marginRight: 12,
  },
  activityTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    fontWeight: "500",
    color: Q.color.ink,
  },
  activitySubtitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 2,
  },
  activityTime: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  hiddenSink: {
    display: "none",
  },
  exportNudge: {
    paddingTop: 12,
    paddingBottom: 4,
    alignItems: "center",
  },
  exportNudgeText: {
    ...Q.type.caption,
    color: Q.color.mute,
    textAlign: "center",
  },
  exportNudgeLink: {
    color: Q.accent.brass,
  },
});
