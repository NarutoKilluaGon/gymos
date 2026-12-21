import { createElement } from "react";
import TestRenderer, { act } from "react-test-renderer";

import { useFoodLogger } from "@/hooks/use-food-logger";
import * as aiProvider from "@/services/meal-description-ai-provider";
import { estimateCardio } from "@/services/nourish/cardio";
import { resolveStage1 } from "@/services/nourish/resolve-log";
import type { DraftItem } from "@/types/nourish";

jest.mock("@/utils/toast", () => ({
  showToast: jest.fn(),
  showUndoToast: jest.fn(),
}));

function mountLogger() {
  let latest!: ReturnType<typeof useFoodLogger>;
  function Harness() {
    latest = useFoodLogger({
      dayKey: "2026-10-20",
      saved: [],
      filled: new Set(),
      save: jest.fn().mockResolvedValue(true),
    });
    return null;
  }
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(createElement(Harness));
  });
  return {
    get current() {
      return latest;
    },
    unmount() {
      act(() => renderer.unmount());
    },
  };
}

describe("Verification V01–V04 regressions", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it("V02: invalid quantity ('-2 eggs') is NEVER sent to AI even when provider is available", async () => {
    const estimate = jest.fn().mockResolvedValue({
      foods: [
        {
          name: "Boiled egg",
          estimatedAmount: 1,
          unit: "piece",
          calories: 70,
          protein: 6,
          carbs: 1,
          fat: 5,
          confidence: 0.7,
        },
      ],
    });
    jest.spyOn(aiProvider, "getDescriptionAiProvider").mockReturnValue({ estimate });

    const hook = mountLogger();
    await act(async () => {
      await hook.current.submit("-2 eggs");
      await Promise.resolve();
    });

    expect(estimate).not.toHaveBeenCalled();
    expect(hook.current.review?.stagedSegments?.[0].status).toBe("failed");
    expect(hook.current.review?.stagedSegments?.[0].error).toContain("Invalid quantity");
    hook.unmount();
  });

  it("V02: missing serving conversion stays local and never goes into AI unknownSegments", async () => {
    const { resolutions, unknownSegments } = await resolveStage1(
      ["1 serving Test Paneer"],
      [
        {
          id: "sf-1",
          name: "Test Paneer",
          qty: "100 g",
          basis: { kind: "per_100g" },
          calories: 300,
          protein: 20,
          carbs: 4,
          fat: 22,
          createdAt: "2026-10-01T00:00:00Z",
        },
      ],
    );

    expect(resolutions[0].status).toBe("needs-input");
    expect(unknownSegments).toHaveLength(0);
  });

  it("V03: useFoodLogger preserves ALL foods returned by a multi-item AI response", async () => {
    const estimate = jest.fn().mockResolvedValue({
      foods: [
        {
          name: "First Mystery Stew",
          estimatedAmount: 1,
          unit: "bowl",
          calories: 300,
          protein: 10,
          carbs: 30,
          fat: 10,
          confidence: 0.7,
        },
        {
          name: "Second Mystery Stew",
          estimatedAmount: 1,
          unit: "bowl",
          calories: 200,
          protein: 8,
          carbs: 20,
          fat: 6,
          confidence: 0.7,
        },
      ],
    });
    jest.spyOn(aiProvider, "getDescriptionAiProvider").mockReturnValue({ estimate });

    const hook = mountLogger();
    await act(async () => {
      await hook.current.submit("unfamiliar verification combo");
      await Promise.resolve();
      await Promise.resolve();
    });

    const items: DraftItem[] = hook.current.review?.items ?? [];
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("First Mystery Stew");
    expect(items[1].name).toBe("Second Mystery Stew");
    hook.unmount();
  });

  it("R05 display polish: 'run 90 sec' displays '90 sec', not '2 min'", () => {
    const est = estimateCardio("run 90 sec", 70);
    expect(est?.detail).toBe("90 sec");
  });
});
