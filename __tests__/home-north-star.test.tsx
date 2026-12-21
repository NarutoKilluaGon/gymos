import AsyncStorage from "@react-native-async-storage/async-storage";
import { createElement } from "react";

import { router } from "expo-router";
import { getDailyMacroTotals, getTodayMeals } from "@/storage/repositories/meals";
import HomeScreen from "@/app/index";
import { getNorthStar, saveNorthStar } from "@/storage/repositories/north-star";
import type { NorthStar } from "@/types/gymos";

// The theme module side-effect-imports a stylesheet Jest cannot parse.
jest.mock("@/global.css", () => ({}));

// Same harness as the other Home suites. The North Star repository and the
// editor components are the real ones — they are what this file tests — and
// everything else Home pulls in is stubbed.
jest.mock("expo-router", () => {
  const { useEffect } = require("react");

  return {
    router: { navigate: jest.fn(), push: jest.fn() },
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
let mockFoodSheet: { visible: boolean; onClose: () => void; onLogged: () => void } | undefined;
jest.mock("@/components/nutrition/log-food-sheet", () => ({
  LogFoodSheet: (props: typeof mockFoodSheet) => { mockFoodSheet = props; return null; },
}));
jest.mock("@/utils/toast", () => ({ showToast: jest.fn(), showUndoToast: jest.fn() }));
jest.mock("@/contexts/modules-context", () => ({
  useModules: () => ({ enabled: { workouts: true, nutrition: true } }),
}));
jest.mock("@/hooks/use-weight-unit", () => ({
  useWeightUnit: () => ({ unit: "kg", toggle: jest.fn() }),
}));

jest.mock("@/components/dashboard/workout-card", () => ({ WorkoutCard: () => null }));
jest.mock("@/components/dashboard/daily-targets-card", () => ({ DailyTargetsCard: () => null }));
jest.mock("@/components/dashboard/supplement-log-sheet", () => ({ SupplementLogSheet: () => null }));
jest.mock("@/components/dashboard/greeting", () => ({ Greeting: () => null }));
jest.mock("@/components/dashboard/streak-card", () => ({ StreakCard: () => null }));
jest.mock("@/components/dashboard/first-run-checklist", () => ({ FirstRunChecklistCard: () => null }));
jest.mock("@/components/ui/fade-in", () => ({
  FadeIn: (props: { children: unknown }) => props.children,
}));
jest.mock("@/components/fab/gym-fab", () => ({ GymFAB: () => null }));
jest.mock("@/components/quick-add/body-sheet", () => ({ BodySheet: () => null }));
jest.mock("@/components/quick-add/sleep-sheet", () => ({ SleepSheet: () => null }));
jest.mock("@/components/quick-add/journal-sheet", () => ({ JournalSheet: () => null }));
jest.mock("@/components/nutrition/more-sheets", () => ({ CardioSheet: () => null }));
jest.mock("@/components/hub/export-sheet", () => ({ ExportSheet: () => null }));

jest.mock("@/storage/repositories/journal", () => ({ addJournalEntry: jest.fn() }));
jest.mock("@/storage/repositories/meals", () => ({
  getDailyMacroTotals: jest.fn(async () => ({ protein: 0 })),
  getTodayMeals: jest.fn(async () => []),
}));
jest.mock("@/storage/repositories/nourish-settings", () => ({
  getNourishSettings: jest.fn(async () => ({ protein: 150 })),
}));
jest.mock("@/storage/repositories/nourish-cardio", () => ({ addCardioLog: jest.fn() }));
jest.mock("@/storage/repositories/onboarding", () => ({
  getChecklistDismissed: jest.fn(async () => true),
  setChecklistDismissed: jest.fn(),
}));
jest.mock("@/storage/repositories/forge-settings", () => ({
  getForgeSettings: jest.fn(async () => ({
    plans: [],
    activePlanId: "",
    restSeconds: 90,
    barKg: 20,
    routinesImported: true,
  })),
}));
jest.mock("@/storage/repositories/supplement-logs", () => ({
  getEnabledSupplementProgress: jest.fn(async () => ({ total: 0, taken: 0 })),
}));
jest.mock("@/storage/repositories/sleep", () => ({
  deleteSleepSession: jest.fn(),
  getAllSleep: jest.fn(async () => []),
  getTodaySleep: jest.fn(async () => []),
  logSleepDuration: jest.fn(),
  restoreSleepSession: jest.fn(),
}));
jest.mock("@/storage/repositories/steps", () => ({ getTodaySteps: jest.fn(async () => 0) }));
jest.mock("@/storage/repositories/water", () => ({
  addWater: jest.fn(),
  getTodayWater: jest.fn(async () => 0),
}));
jest.mock("@/storage/repositories/workout-sessions", () => ({
  getActiveSession: jest.fn(async () => null),
  getAllSessions: jest.fn(async () => []),
}));
jest.mock("@/services/streak", () => ({
  getStreak: jest.fn(async () => ({ days: 0, todayActive: false })),
}));
jest.mock("@/services/export", () => ({ shouldShowExportNudge: jest.fn(async () => false) }));
jest.mock("@/services/progress-photos", () => ({ pickAndSavePhotoFromLibrary: jest.fn() }));

/* eslint-disable @typescript-eslint/no-require-imports */
// react-test-renderer ships with jest-expo (no @types), so load it untyped.
const TestRenderer = require("react-test-renderer");
const act: (callback: () => unknown) => Promise<void> = TestRenderer.act;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Renderer = { root: any; unmount: () => void };

async function renderHome(): Promise<Renderer> {
  let renderer: Renderer | undefined;

  await act(async () => {
    renderer = TestRenderer.create(createElement(HomeScreen));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  return renderer!;
}

async function press(renderer: Renderer, label: string) {
  await act(async () => {
    renderer.root.findByProps({ accessibilityLabel: label }).props.onPress();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const texts = (renderer: Renderer): string[] =>
  renderer.root
    .findAll((node: any) => typeof node.type === "string")
    .flatMap((node: any) => (typeof node.props?.children === "string" ? [node.props.children] : []));

const GOAL: NorthStar = {
  title: "Waist 23 in",
  why: "Feel light and agile",
  lastChangedAt: "2026-10-01T00:00:00.000Z",
  metric: "waist",
  targetValue: 23,
  unit: "in",
  direction: "down",
  goalType: "loseWeight",
  baseline: 30,
};

let mounted: Renderer | undefined;

beforeEach(async () => {
  await AsyncStorage.clear();
});

afterEach(async () => {
  await act(async () => mounted?.unmount());
  mounted = undefined;
});

describe("Home's North Star is editable", () => {
  it("shows an empty state, not a placeholder goal, on a fresh install", async () => {
    mounted = await renderHome();

    expect(await getNorthStar()).toBeNull();
    expect(texts(mounted)).toContain("Set your North Star");
    expect(texts(mounted)).not.toContain("18 inch biceps");
  });

  it("opens the create form from the empty-state card when no goal exists", async () => {
    mounted = await renderHome();

    await press(mounted, "Set your North Star");

    expect(texts(mounted)).toContain("Set your North Star");
    expect(texts(mounted)).toContain("What are you working toward?");
  });

  it("opens the editor from the hero when a goal exists, prefilled", async () => {
    // The hero is the only control with this label, so pressing it is
    // unambiguous: no second "edit" affordance competes for the tap.

    await saveNorthStar(GOAL);
    mounted = await renderHome();

    expect(texts(mounted)).toContain("Waist 23 in");

    await press(mounted, "Edit your North Star");

    // The editor is open and holding the stored goal, not an empty form.
    expect(texts(mounted)).toContain("Your North Star");
    const titleInput = mounted.root.findByProps({ accessibilityLabel: "North Star title" });
    expect(titleInput.props.value).toBe("Waist 23 in");
  });

  it("persists an edited goal across a fresh Home mount", async () => {
    await saveNorthStar(GOAL);
    mounted = await renderHome();

    await press(mounted, "Edit your North Star");
    await act(async () => {
      mounted!.root
        .findByProps({ accessibilityLabel: "North Star title" })
        .props.onChangeText("Waist 20 in");
      mounted!.root
        .findByProps({ accessibilityLabel: "Target value" })
        .props.onChangeText("20");
    });
    await press(mounted, "Save North Star");

    expect((await getNorthStar())?.title).toBe("Waist 20 in");
    expect((await getNorthStar())?.targetValue).toBe(20);

    // Reload the screen the way a relaunch would.
    await act(async () => mounted?.unmount());
    mounted = await renderHome();

    expect(texts(mounted)).toContain("Waist 20 in");
  });
});


it("logs food on Home and refreshes totals without navigating away", async () => {
  (router.push as jest.Mock).mockClear();
  mounted = await renderHome();
  await press(mounted, "Log meal");
  expect(mockFoodSheet?.visible).toBe(true);
  expect(router.push).not.toHaveBeenCalled();

  (getDailyMacroTotals as jest.Mock).mockResolvedValueOnce({ calories: 420, protein: 24, carbs: 60, fat: 10 });
  (getTodayMeals as jest.Mock).mockResolvedValueOnce([{
    id: "sample", name: "Oats", calories: 420, protein: 24, timestamp: new Date().toISOString(),
  }]);
  await act(async () => {
    mockFoodSheet!.onClose();
    mockFoodSheet!.onLogged();
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect(texts(mounted).some((text) => text.startsWith("420 of "))).toBe(true);
  expect(texts(mounted).some((text) => text.startsWith("24 of ") && text.endsWith("g protein"))).toBe(true);
});
