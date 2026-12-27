import AsyncStorage from "@react-native-async-storage/async-storage";
import { createElement } from "react";

import CompassScreen from "@/app/compass";
import { getNorthStarProgress } from "@/services/insights";
import { addMeasurement } from "@/storage/repositories/measurements";
import { saveNorthStar } from "@/storage/repositories/north-star";
import { convertLength, setLengthUnit } from "@/storage/repositories/preferences";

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

const textOf = (renderer: { toJSON: () => unknown }): string => {
  const collect = (node: any): string => {
    if (node === null || node === undefined) return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(collect).join("");
    if (Array.isArray(node.children)) return node.children.map(collect).join("");
    if (typeof node === "object" && node.props) return collect(node.props.children);
    return "";
  };

  return collect(renderer.toJSON());
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("length units", () => {
  it("converts inches and centimetres both ways", () => {
    expect(convertLength(10, "in", "cm")).toBeCloseTo(25.4, 5);
    expect(convertLength(25.4, "cm", "in")).toBeCloseTo(10, 5);
    expect(convertLength(10, "in", "in")).toBe(10);
  });

  it("converts a stored goal target into the unit of the readings", async () => {
    await saveNorthStar({
      title: "Waist goal",
      why: "",
      metric: "waist",
      targetValue: 30,
      unit: "in",
      baseline: 34,
      direction: "down",
    });
    await addMeasurement({ type: "waist", value: 76.2, unit: "cm" });

    const progress = await getNorthStarProgress();

    expect(progress?.unit).toBe("cm");
    expect(progress?.target).toBeCloseTo(76.2, 5);
  });

  it("shows waist history in the chosen display unit", async () => {
    await setLengthUnit("cm");
    await addMeasurement({ type: "waist", value: 22, unit: "in" });

    let renderer: { toJSON: () => unknown; unmount: () => void } | undefined;

    await act(async () => {
      renderer = TestRenderer.create(createElement(CompassScreen));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const shown = textOf(renderer!);

    expect(shown).toContain("55.9 cm");

    await act(async () => renderer!.unmount());
  });
});
