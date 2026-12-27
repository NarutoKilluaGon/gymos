import { useCallback, useEffect, useState } from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from "react-native";

import { useRouter } from "expo-router";

import { InsightsView } from "@/components/nutrition/insights-view";
import { KitchenView } from "@/components/nutrition/kitchen-view";
import { MeView } from "@/components/nutrition/me-view";
import { GuardSheet } from "@/components/nutrition/more-sheets";
import { Seg } from "@/components/nutrition/nourish-ui";
import { TodayView } from "@/components/nutrition/today-view";
import { NOURISH } from "@/constants/design";
import { ThemeProvider } from "@/contexts/theme-context";
import { Screen } from "@/components/ds/screen";
import { ScreenHeader } from "@/components/ds/screen-header";
import { TabTourBanner } from "@/components/ds/tab-tour-banner";
import { Q } from "@/constants/quiet";
import { pingProxyHealth } from "@/services/meal-estimator";
import { useNourish } from "@/hooks/use-nourish";
import {
  daysSinceLastChange,
  shouldGuardChange,
  withChange,
} from "@/services/nourish/targets";
import type { NourishSettings } from "@/types/nourish";
import { showToast } from "@/utils/toast";

export type NourishViewId = "today" | "insights" | "kitchen" | "me";

const NOURISH_TABS = [
  { value: "today", label: "Today" },
  { value: "insights", label: "Insights" },
  { value: "kitchen", label: "Kitchen" },
  { value: "me", label: "Me" },
] as const;

type PendingChange = {
  patch: Partial<NourishSettings>;
  description: string;
};

export function NourishApp({ requestedView }: { requestedView?: NourishViewId }) {
  const nourish = useNourish();
  const [view, setView] = useState<NourishViewId>(requestedView ?? "today");
  // Re-apply a deep-linked view when the route param changes while the tab
  // stays mounted (adjusting state during render, not in an effect).
  const [seenRequest, setSeenRequest] = useState(requestedView);
  const [pending, setPending] = useState<PendingChange | null>(null);

  const router = useRouter();

  const changeView = useCallback((next: NourishViewId) => {
    setView(next);
    router.setParams({ view: next });
  }, [router]);

  if (requestedView !== seenRequest) {
    setSeenRequest(requestedView);

    if (requestedView) setView(requestedView);
  }

  useEffect(() => {
    pingProxyHealth();
  }, []);

  useEffect(() => {
    if (view === "today") return;

    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        changeView("today");

        return true;
      },
    );

    return () => subscription.remove();
  }, [changeView, view]);

  const settings = nourish.data?.settings;

  async function apply(change: PendingChange) {
    if (!settings) return;

    const next = withChange(settings, change.patch, change.description, new Date());
    const ok = await nourish.actions.saveSettings(next);

    if (ok) showToast("Targets updated", "success");
  }

  /** Targets changed twice inside two weeks make it hard to tell what is
   *  working, so a second change asks first. */
  function requestChange(
    patch: Partial<NourishSettings>,
    description: string,
  ) {
    if (!settings) return;

    if (shouldGuardChange(settings.changeLog, new Date())) {
      setPending({ patch, description });
    } else {
      void apply({ patch, description });
    }
  }

  const fullDate = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  const nourishContext =
    view === "today"
      ? fullDate
      : view === "insights"
        ? "Insights"
        : view === "kitchen"
          ? "Kitchen"
          : "Targets";

  return (
    <ThemeProvider theme={NOURISH}>
      <Screen scroll={false}>
        <KeyboardAvoidingView
          style={s.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScreenHeader
            module="Nourish"
            accentColor={Q.accent.sage}
            context={nourishContext}
            onBack={view !== "today" ? () => changeView("today") : undefined}
          />
          <View style={{ paddingHorizontal: 16 }}>
            <TabTourBanner tab="nourish" accentColor={Q.accent.sage} />
          </View>

          <View style={s.tabs}>
            <Seg
              options={NOURISH_TABS}
              value={view}
              accentColor={Q.accent.sage}
              onChange={changeView}
            />
          </View>

          {view === "today" ? <TodayView nourish={nourish} /> : null}
          {view === "insights" ? (
            <InsightsView nourish={nourish} />
          ) : null}
          {view === "kitchen" ? <KitchenView nourish={nourish} /> : null}
          {view === "me" ? (
            <MeView nourish={nourish} onChangeSettings={requestChange} />
          ) : null}

          <GuardSheet
            visible={pending !== null}
            daysAgo={
              settings ? (daysSinceLastChange(settings.changeLog, new Date()) ?? 0) : 0
            }
            onKeep={() => setPending(null)}
            onProceed={() => {
              const change = pending;

              setPending(null);

              if (change) void apply(change);
            }}
          />
        </KeyboardAvoidingView>
      </Screen>
    </ThemeProvider>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  tabs: { paddingHorizontal: 0, marginBottom: 12 },
});
