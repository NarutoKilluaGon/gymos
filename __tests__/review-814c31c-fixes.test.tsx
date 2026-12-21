import { createElement } from "react";
import { Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";

import { ReviewSheet } from "@/components/nutrition/log-sheets";
import { CardioSheet } from "@/components/nutrition/more-sheets";
import { Button, Field } from "@/components/nutrition/nourish-ui";
import { useFoodLogger } from "@/hooks/use-food-logger";
import {
  clearAiCacheMemory,
  resolveSegments,
} from "@/services/nourish/resolve-log";
import * as savedFoodsRepo from "@/storage/repositories/saved-foods";
import type { SavedFood } from "@/storage/repositories/saved-foods";

jest.mock("lucide-react-native", () => new Proxy({}, { get: () => () => null }));
jest.mock("@/utils/toast", () => ({
  showToast: jest.fn(),
  showUndoToast: jest.fn(),
}));
jest.mock("@/utils/haptics", () => ({
  hapticLight: jest.fn(),
  hapticSuccess: jest.fn(),
  hapticSelection: jest.fn(),
}));
jest.mock("@/utils/motion", () => ({
  useReducedMotion: () => true,
}));
jest.mock("@/storage/repositories/saved-foods", () => {
  const actual = jest.requireActual("@/storage/repositories/saved-foods");
  return {
    ...actual,
    updateSavedFood: jest.fn(async (id: string, patch: Partial<SavedFood>) => ({
      id,
      ...patch,
    })),
  };
});

describe("814c31c review fixes", () => {
  beforeEach(() => {
    clearAiCacheMemory();
    jest.clearAllMocks();
  });

  test("CardioSheet keeps sheet open on partial failure and retries only failed segment", async () => {
    const save = jest
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const close = jest.fn();

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        createElement(CardioSheet, {
          visible: true,
          onClose: close,
          initialText: "30 min cycling + 20 min walk",
          weightKg: 70,
          onSave: save,
        }),
      );
    });

    // First attempt: first succeeds, second fails -> stay open with error
    const firstSaveBtn = renderer.root
      .findAllByType(Button)
      .find((b) => String(b.props.label).startsWith("Save"));
    await act(async () => {
      firstSaveBtn?.props.onPress();
    });

    expect(save).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();

    const texts = renderer.root
      .findAllByType(Text)
      .map((t) => String(t.props.children));
    expect(texts.some((t) => t.includes("Saved 1 of 2"))).toBe(true);

    // Retry: only the failed second segment is retried, then sheet closes
    const retrySaveBtn = renderer.root
      .findAllByType(Button)
      .find((b) => String(b.props.label).startsWith("Save"));
    await act(async () => {
      retrySaveBtn?.props.onPress();
    });

    expect(save).toHaveBeenCalledTimes(3);
    expect(save.mock.calls[2][0].activity).toBe("walking");
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("resolveSegments preserves all foods returned by AI for Kitchen consumers", async () => {
    const provider = {
      estimate: jest.fn(async () => ({
        foods: [
          {
            name: "Kitchen Mystery Curry",
            quantityText: "1 bowl",
            estimatedAmount: 1,
            unit: "bowl",
            calories: 320,
            protein: 14,
            carbs: 28,
            fat: 16,
            confidence: 0.7,
            nutritionSource: "ai" as const,
          },
          {
            name: "Kitchen Mystery Bread",
            quantityText: "2 slices",
            estimatedAmount: 2,
            unit: "slice",
            calories: 180,
            protein: 6,
            carbs: 34,
            fat: 2,
            confidence: 0.7,
            nutritionSource: "ai" as const,
          },
        ],
        totals: { calories: 500, protein: 20, carbs: 62, fat: 18 },
      })),
    };

    const rows = await resolveSegments("Kitchen mystery combo", {
      provider,
      fresh: true,
      saved: [],
    });

    expect(provider.estimate).toHaveBeenCalledTimes(1);
    const items = rows.map((r) => r.item).filter(Boolean);
    expect(items).toHaveLength(2);
    expect(items[0]?.calories).toBe(320);
    expect(items[1]?.calories).toBe(180);
  });

  test("ReviewSheet inline conversion prompt resolves per_100g serving and saves personal serving size", async () => {
    const paneer: SavedFood = {
      id: "paneer-1",
      name: "Paneer",
      qty: "100 g",
      calories: 300,
      protein: 18,
      carbs: 4,
      fat: 22,
      uses: 1,
      basis: { kind: "per_100g" },
      confidence: 0.9,
      provenance: { category: "user_entered", portionQuality: "measured_serving" },
      createdAt: "2026-12-01T00:00:00.000Z",
      lastUsedAt: "2026-12-01T00:00:00.000Z",
    };

    let latest!: ReturnType<typeof useFoodLogger>;
    function Harness() {
      latest = useFoodLogger({
        dayKey: "2026-12-21",
        saved: [paneer],
        filled: new Set(),
        save: jest.fn(async () => true),
      });
      return createElement(ReviewSheet, { logger: latest });
    }

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(createElement(Harness));
    });

    await act(async () => {
      await latest.submit("1 serving Paneer");
    });

    // Should be blocked with an inline conversion prompt (not 3 kcal!)
    expect(latest.review?.stagedSegments?.[0]?.status).toBe("failed");
    expect(latest.review?.stagedSegments?.[0]?.needsConversion).toMatchObject({
      savedFoodId: "paneer-1",
      basisKind: "per_100g",
    });

    // Fill 150 g in the inline Field and tap Apply (checkbox defaults to checked)
    const convField = renderer.root
      .findAllByType(Field)
      .find((f) => String(f.props.label).includes("g per 1"));
    expect(convField).toBeTruthy();

    await act(async () => {
      convField!.props.onChangeText("150");
    });

    const applyBtn = renderer.root.findAll(
      (n) =>
        typeof n.props?.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.includes("Apply g conversion") &&
        typeof n.props?.onPress === "function",
    )[0];
    expect(applyBtn).toBeTruthy();

    await act(async () => {
      applyBtn!.props.onPress();
    });

    expect(savedFoodsRepo.updateSavedFood).toHaveBeenCalledWith("paneer-1", {
      basis: expect.objectContaining({
        kind: "per_100g",
        servingMassG: 150,
      }),
    });
    expect(latest.review?.stagedSegments?.[0]?.status).toBe("matched");
    expect(latest.review?.items[0]?.calories).toBe(450);
  });
});
