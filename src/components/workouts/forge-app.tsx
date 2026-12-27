import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import { createDraftRegistry, ForgeSession } from "@/components/workouts/forge-session";
import { HistoryView } from "@/components/workouts/forge-history";
import { PlanView } from "@/components/workouts/forge-plan";
import { TodayView } from "@/components/workouts/forge-today";
import { SessionDetailView } from "@/components/workouts/session-detail-view";
import { Seg } from "@/components/workouts/forge-ui";
import { F } from "@/constants/forge-theme";
import { FORGE } from "@/constants/design";
import { ThemeProvider } from "@/contexts/theme-context";
import { Screen } from "@/components/ds/screen";
import { ScreenHeader } from "@/components/ds/screen-header";
import { TabTourBanner } from "@/components/ds/tab-tour-banner";
import { Q } from "@/constants/quiet";
import { dayFor } from "@/services/forge/plan";
import { activePlan } from "@/services/forge/settings";
import { getTodayKey } from "@/utils/date";
import { useForge } from "@/hooks/use-forge";
import { createSessionIfNoneActive } from "@/storage/repositories/workout-sessions";
import { createId } from "@/utils/id";
import { showToast } from "@/utils/toast";
import type { WorkoutSession } from "@/types/gymos";

type Tab = "today" | "plan" | "history";

const TABS = [
  { value: "today", label: "Today" },
  { value: "plan", label: "Plan" },
  { value: "history", label: "History" },
] as const;

export function ForgeApp() {
  const forge = useForge();
  const [tab, setTab] = useState<Tab>("today");
  const [open, setOpen] = useState<WorkoutSession | null>(null);
  const { data, unit, actions, reload } = forge;
  const flushRef = useRef<(() => Promise<void>) | null>(null);
  const closing = useRef(false);
  const [editingSession, setEditingSession] = useState(false);
  // Number fields on the Plan tab; committed before the tab is left.
  const [planDrafts] = useState(createDraftRegistry);

  /**
   * Leave the open session. The session's save queue is drained first, so the
   * reload below always reads the latest edit instead of racing it.
   */
  const closeSession = useCallback(async () => {
    if (closing.current) return;

    closing.current = true;

    try {
      await flushRef.current?.();
      setEditingSession(false);
      setOpen(null);
      await reload();
    } finally {
      closing.current = false;
    }
  }, [reload]);

  /** Open a workout from what is stored, not from the list held in memory. */
  const openSession = useCallback(
    async (stale: WorkoutSession) => {
      const fresh = await actions.resume(stale.id);

      setEditingSession(false);
      if (fresh) setOpen(fresh);
      else void reload();
    },
    [actions, reload],
  );

  const handleRepeatWorkout = useCallback(
    async (stale: WorkoutSession) => {
      const exercises = stale.exercises.map((e) => ({
        id: createId(),
        exerciseId: e.exerciseId,
        name: e.name,
        sets: e.sets.map((st) => ({
          id: createId(),
          reps: st.reps,
          weight: st.weight,
          completed: false,
          warmup: st.warmup,
          failure: false,
        })),
        bodyweight: e.bodyweight,
        loadType: e.loadType,
        group: e.group,
        repTarget: e.repTarget,
      }));

      const newSession: WorkoutSession = {
        id: createId(),
        name: stale.name,
        date: getTodayKey(),
        startedAt: new Date().toISOString(),
        exercises,
        planId: stale.planId,
        dayId: stale.dayId,
      };

      try {
        const { session: saved } = await createSessionIfNoneActive(newSession);
        await reload();
        setEditingSession(false);
        setOpen(saved);
      } catch {
        showToast("Couldn't start workout");
      }
    },
    [reload],
  );

  useEffect(() => {
    if (!open) return;

    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      void closeSession();

      return true;
    });

    return () => subscription.remove();
  }, [open, closeSession]);

  // Leaving the foreground can end the process before any blur or unmount
  // runs, so commit every typed-but-uncommitted field now (Plan tab and open
  // session) and let the open session's save queue drain.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") return;

      planDrafts.flushAll();
      flushRef.current?.().catch(() => undefined);
    });

    return () => subscription.remove();
  }, [planDrafts]);

  if (!data) {
    return (
      <ThemeProvider theme={FORGE}>
        <Screen scroll={false}>
          <View style={s.center}>
            <ActivityIndicator color={F.acc} />
          </View>
        </Screen>
      </ThemeProvider>
    );
  }

  if (open) {
    if (open.endedAt && !editingSession) {
      return (
        <ThemeProvider theme={FORGE}>
          <SessionDetailView
            session={open}
            allSessions={data.sessions}
            unit={unit}
            onBack={() => void closeSession()}
            onEditSession={() => setEditingSession(true)}
            onRepeatWorkout={(s) => void handleRepeatWorkout(s)}
            onDeleteSession={async (s) => {
              await actions.remove(s.id);
              void closeSession();
            }}
          />
        </ThemeProvider>
      );
    }

    return (
      <ThemeProvider theme={FORGE}>
        <ForgeSession
          key={open.id}
          initial={open}
          data={data}
          unit={unit}
          flushRef={flushRef}
          onClose={() => void closeSession()}
          onDelete={actions.remove}
          onRestore={actions.restore}
          onCreateExercise={actions.addCustom}
          onChanged={() => void reload()}
        />
      </ThemeProvider>
    );
  }

  const todayKey = getTodayKey();
  const plannedDay = forge.data
    ? dayFor(
        activePlan(forge.data.settings) ?? undefined,
        todayKey,
        todayKey,
        forge.data.sessions,
      )
    : null;
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(
    new Date(),
  );
  const forgeContext =
    tab === "today"
      ? `${plannedDay?.name || "Push"} · ${weekday}`
      : tab === "plan"
        ? "Plan"
        : "History";

  return (
    <ThemeProvider theme={FORGE}>
      <Screen scroll={false}>
        <ScreenHeader
          module="Forge"
          accentColor={Q.accent.ember}
          context={forgeContext}
        />
        <View style={{ paddingHorizontal: 16 }}>
          <TabTourBanner tab="forge" accentColor={Q.accent.ember} />
        </View>
        <View style={s.tabs}>
          <Seg
            options={TABS}
            value={tab}
            accentColor={Q.accent.ember}
            onChange={(next) => {
              planDrafts.flushAll();
              setTab(next);
            }}
          />
        </View>

        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {tab === "today" ? (
            <TodayView
              data={data}
              unit={unit}
              weightKg={forge.weightKg}
              onGoPlan={() => setTab("plan")}
              onOpen={(session) => void openSession(session)}
              onStart={(input) => {
                void actions.begin(input).then((session) => {
                  if (session) setOpen(session);
                });
              }}
              onAddCardio={actions.addCardio}
              onRemoveCardio={(day, id) => void actions.removeCardio(day, id)}
              onRestoreCardio={(day, log, index) => void actions.restoreCardio(day, log, index)}
              onSaveSession={actions.save}
              onDiscardSession={actions.remove}
            />
          ) : null}
          {tab === "plan" ? (
            <PlanView
              data={data}
              unit={unit}
              onSave={actions.saveSettings}
              onCreateExercise={actions.addCustom}
              onRenameCustom={actions.renameCustom}
              drafts={planDrafts}
            />
          ) : null}
          {tab === "history" ? (
            <HistoryView
              data={data}
              unit={unit}
              onOpen={(session) => void openSession(session)}
              onDelete={actions.remove}
              onRestore={actions.restore}
            />
          ) : null}
        </ScrollView>
      </Screen>
    </ThemeProvider>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  tabs: { marginBottom: 12 },
  scroll: { flex: 1 },
  content: { paddingBottom: 120 },
});
