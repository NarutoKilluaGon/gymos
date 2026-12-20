import { createElement } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Text } from "react-native";

import { ExerciseCard } from "@/components/workouts/exercise-card";
import { FinishSheet } from "@/components/workouts/forge-sheets";
import type { WorkoutExercise } from "@/types/gymos";

jest.mock(
  "lucide-react-native",
  () =>
    new Proxy(
      {},
      {
        get: () => () => null,
      },
    ),
);

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
  NotificationFeedbackType: { Success: "success" },
}));

jest.mock("expo-image-picker", () => ({}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

function textsOf(renderer: TestRenderer.ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join("") : String(children ?? "");
    });
}

describe("Step 07: Forge faster session flow & visible conventions", () => {
  const baseCallbacks = {
    onOptionsPress: jest.fn(),
    onAddSet: jest.fn(),
    onToggleWarmup: jest.fn(),
    onRemoveSet: jest.fn(),
    onWeightCommit: jest.fn(),
    onRepsCommit: jest.fn(),
    onToggleDone: jest.fn(),
  };

  it("shows KG EACH for dumbbell per_limb convention", () => {
    const ex: WorkoutExercise = {
      id: "e1",
      exerciseId: "db-bench",
      name: "Dumbbell Bench Press",
      loadType: "dumbbell",
      sets: [{ id: "s1", reps: 10, weight: 12.5, unit: "kg", completed: false }],
    };

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        createElement(ExerciseCard, {
          exercise: ex,
          exerciseIndex: 0,
          unit: "kg",
          ...baseCallbacks,
        }),
      );
    });

    expect(textsOf(renderer)).toContain("KG EACH");
    act(() => renderer.unmount());
  });

  it("shows STACK KG for machine stack convention", () => {
    const ex: WorkoutExercise = {
      id: "e2",
      exerciseId: "lat-pulldown",
      name: "Lat Pulldown",
      loadType: "machine",
      sets: [{ id: "s1", reps: 10, weight: 45, unit: "kg", completed: false }],
    };

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        createElement(ExerciseCard, {
          exercise: ex,
          exerciseIndex: 0,
          unit: "kg",
          ...baseCallbacks,
        }),
      );
    });

    expect(textsOf(renderer)).toContain("STACK KG");
    act(() => renderer.unmount());
  });

  it("shows progression explanation without auto-applying", () => {
    const ex: WorkoutExercise = {
      id: "e3",
      exerciseId: "db-bench",
      name: "DB Bench",
      loadType: "dumbbell",
      sets: [{ id: "s1", reps: 10, weight: 10, unit: "kg", completed: false }],
    };

    const onApply = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        createElement(ExerciseCard, {
          exercise: ex,
          exerciseIndex: 0,
          unit: "kg",
          progressionSuggestion: {
            suggestedWeight: 12.5,
            unit: "kg",
            text: "Try 12.5 kg each today",
            explanation: "Hit 10+ reps in 2 recent sessions.",
          },
          onApplyProgression: onApply,
          ...baseCallbacks,
        }),
      );
    });

    const texts = textsOf(renderer);
    expect(texts).toContain("Try 12.5 kg each today");
    expect(texts).toContain("Hit 10+ reps in 2 recent sessions.");
    expect(onApply).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it("FinishSheet defaults to saving completed sets neutrally when some sets are unticked", () => {
    const onFinish = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        createElement(FinishSheet, {
          visible: true,
          onClose: jest.fn(),
          open: 2,
          onFinish,
        }),
      );
    });

    const texts = textsOf(renderer);
    expect(texts.some((t) => t.includes("2 uncompleted sets will be left out"))).toBe(true);
    expect(texts).toContain("Save completed sets");
    act(() => renderer.unmount());
  });
});
