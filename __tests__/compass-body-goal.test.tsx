import AsyncStorage from "@react-native-async-storage/async-storage";
import { createElement } from "react";

import CompassScreen from "@/app/compass";
import { addMeasurement } from "@/storage/repositories/measurements";
import { saveNorthStar } from "@/storage/repositories/north-star";

// The theme module side-effect-imports a stylesheet Jest cannot parse.
jest.mock("@/global.css", () => ({}));

jest.mock("expo-router", () => {
  const { useEffect } = require("react");

  return {
    router: { navigate: jest.fn(), push: jest.fn() },
    useRouter: () => ({ push: jest.fn(), navigate: jest.fn() }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});

jest.mock("@/storage/repositories/photo-lock", () => ({
  authenticatePhotoAccess: jest.fn(async () => true),
}));

jest.mock("@/components/quick-add/body-sheet", () => ({ BodySheet: () => null }));
jest.mock("@/components/compass/photo-compare", () => ({
  PhotoTimelineView: () => null,
}));
jest.mock("@/components/compass/era-view", () => ({ EraView: () => null }));
jest.mock("@/components/workouts/records-view", () => ({
  RecordsView: () => null,
  getRecentRecords: () => [],
}));
jest.mock("@/components/dashboard/north-star-setup-card", () => ({
  NorthStarSetupCard: () => null,
  NorthStarEditorSheet: () => null,
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const TestRenderer = require("react-test-renderer");
const act: (callback: () => unknown) => Promise<void> = TestRenderer.act;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Renderer = { root: any; toJSON: () => unknown; unmount: () => void };

async function renderCompass(): Promise<Renderer> {
  let renderer: Renderer | undefined;

  await act(async () => {
    renderer = TestRenderer.create(createElement(CompassScreen));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  return renderer!;
}

/** Concatenated text of the rendered tree — a value split across text
 *  nodes ("22", " ", "in") still reads as one string. */
const textOf = (renderer: Renderer): string => {
  const collect = (node: any): string => {
    if (node === null || node === undefined) return "";
    if (typeof node === "string" || typeof node === "number") {
      return String(node);
    }
    if (Array.isArray(node)) return node.map(collect).join("");
    // react-test-renderer's toJSON puts host children in `.children` and
    // removes them from `.props`.
    if (Array.isArray(node.children)) return node.children.map(collect).join("");
    if (typeof node === "object" && node.props) return collect(node.props.children);
    return "";
  };

  return collect(renderer.toJSON());
};

let mounted: Renderer | undefined;

beforeEach(async () => {
  await AsyncStorage.clear();
});

afterEach(async () => {
  await act(async () => mounted?.unmount());
  mounted = undefined;
});

describe("Compass body and goal", () => {
  it.each([
    { baseline: 90, target: 80, current: 85, direction: "down", percent: 50 },
    { baseline: 70, target: 80, current: 75, direction: "up", percent: 50 },
    { baseline: 90, target: 80, current: 79, direction: "down", percent: 100 },
    { baseline: 90, target: 80, current: 92, direction: "down", percent: 0 },
  ] as const)("shows $percent% for a $direction goal from $baseline to $target at $current", async ({ baseline, target, current, direction, percent }) => {
    await saveNorthStar({ title: "Weight goal", why: "", metric: "weight", unit: "kg", baseline, targetValue: target, direction });
    // Exercise conversion too: the reading is in pounds, the goal in kg.
    await addMeasurement({ type: "weight", value: current / 0.45359237, unit: "lb" });
    mounted = await renderCompass();
    const bar = mounted.root.findByProps({ accessibilityLabel: "Goal progress" });
    expect(bar.props.accessibilityValue.now).toBe(percent);
  });

  it("does not substitute weight readings for a waist goal", async () => {
    await saveNorthStar({ title: "Waist goal", why: "", metric: "waist", unit: "cm", baseline: 90, targetValue: 80, direction: "down" });
    await addMeasurement({ type: "weight", value: 85, unit: "kg" });
    mounted = await renderCompass();
    expect(textOf(mounted)).toContain("No waist readings yet.");
    expect(mounted.root.findAllByProps({ accessibilityLabel: "Goal progress" })).toHaveLength(0);
  });

  it("shows a single new waist reading instead of falling back to weight", async () => {
    await addMeasurement({ type: "waist", value: 22, unit: "in" });
    await addMeasurement({ type: "weight", value: 80, unit: "kg" });

    mounted = await renderCompass();
    const shown = textOf(mounted);

    expect(shown).toContain("Waist");
    expect(shown).toContain("22 in");
    expect(shown).toContain("Weight");
    expect(shown).toContain("80 kg");
    expect(shown).toContain("one more reading shows the trend");
  });

  it("draws goal progress from the stored baseline and target", async () => {
    await saveNorthStar({
      title: "Waist 23 in",
      why: "",
      metric: "waist",
      targetValue: 23,
      unit: "in",
      baseline: 30,
      direction: "down",
    });
    await addMeasurement({ type: "waist", value: 22, unit: "in" });

    mounted = await renderCompass();
    const shown = textOf(mounted);

    expect(shown).toContain("Waist 23 in");
    expect(shown).toContain("target 23 in");
    expect(shown).toContain(
      "100% of the way from your starting point to the target.",
    );
  });

  it("invites a goal when none is set and still shows body data", async () => {
    await addMeasurement({ type: "waist", value: 22, unit: "in" });

    mounted = await renderCompass();
    const shown = textOf(mounted);

    expect(shown).toContain("Set your North Star");
    expect(shown).toContain("Set goal");
    expect(shown).toContain("22 in");
    // The range selector offers the 90-day window alongside 7D / 30D / All.
    expect(shown).toContain("90D");
    expect(shown).toContain("Trends");
    // Adherence waits for 7 logged days, so no meals means no row.
    expect(shown).not.toContain("Calorie adherence");
  });
});
