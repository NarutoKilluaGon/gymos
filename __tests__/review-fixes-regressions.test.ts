import AsyncStorage from "@react-native-async-storage/async-storage";

import { getEffectiveTargetForDate } from "@/services/data-contract";
import { setDurationSec } from "@/services/forge/load";
import { setSetValues, swapExercise } from "@/services/forge/ops";
import { logSavedMeal, saveDraft, saveRecipe } from "@/services/nourish/diary";
import { resolvePortionScale } from "@/services/nourish/portion-math";
import { savedFoodToDraft } from "@/services/nourish/resolve-log";
import { normalizeSettings, withChange } from "@/services/nourish/targets";
import { getMealsForDate } from "@/storage/repositories/meals";
import {
  getDayStatusMap,
  markDayComplete,
  resolveDiaryDayStatus,
} from "@/storage/repositories/nourish-day-status";
import { getSavedFoods } from "@/storage/repositories/saved-foods";
import type { WorkoutSession } from "@/types/gymos";
import type { DraftItem } from "@/types/nourish";

describe("Review fixes regression suite (all 6 findings)", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("1. NEVER turns '1 serving' of a 300 kcal / 100 g food into 3 kcal (100x bug)", () => {
    const withServingUnit = resolvePortionScale({
      basis: { kind: "per_100g" },
      eatenAmount: 1,
      eatenUnit: "serving",
    });
    expect(withServingUnit.ok).toBe(false);
    if (!withServingUnit.ok) {
      expect(withServingUnit.reason).toBe("needs_conversion");
    }

    const withNoUnit = resolvePortionScale({
      savedQty: "100 g",
      eatenAmount: 1,
      eatenUnit: undefined,
    });
    expect(withNoUnit.ok).toBe(false);
    if (!withNoUnit.ok) {
      expect(withNoUnit.reason).toBe("needs_conversion");
    }

    // Explicit grams still works accurately (150 g / 100 g = 1.5x)
    const explicitGrams = resolvePortionScale({
      basis: { kind: "per_100g" },
      eatenAmount: 150,
      eatenUnit: "g",
    });
    expect(explicitGrams.ok).toBe(true);
    if (explicitGrams.ok) expect(explicitGrams.factor).toBeCloseTo(1.5, 6);
  });

  it("2. Timed exercises keep displayed reps and durationSec synchronized after swap + edit", () => {
    const now = new Date("2026-10-20T10:00:00Z");
    const session: WorkoutSession = {
      id: "s1",
      name: "Core",
      startedAt: "2026-10-20T09:00:00Z",
      exercises: [
        {
          id: "ex1",
          exerciseId: "bench",
          name: "Bench",
          loadType: "barbell",
          sets: [{ id: "st1", reps: 8, weight: 60, unit: "kg", completed: false }],
        },
      ],
    };

    const swapped = swapExercise(
      session,
      0,
      { exerciseId: "plank", name: "Plank", bodyweight: true, loadType: "timed" },
      now,
    );
    const updated = setSetValues(swapped, 0, 0, { reps: 60 }, now);
    const ex = updated.exercises[0];
    expect(ex.sets[0].reps).toBe(60);
    expect(ex.sets[0].durationSec).toBe(60);
    expect(setDurationSec(ex, ex.sets[0])).toBe(60);
  });

  it("3. Preserves estimated confidence (0.55) and recipe provenance through save, remember, and reuse", async () => {
    const estimated: DraftItem = {
      name: "Street Chaat",
      qty: "1 plate",
      calories: 320,
      protein: 8,
      carbs: 48,
      fat: 11,
      confidence: 0.55,
      multiplier: 1,
      source: "ai",
      provenance: {
        category: "ai_estimate",
        portionQuality: "user_estimate",
      },
    };

    await saveDraft({
      items: [estimated],
      slot: "Snacks",
      at: "17:00",
      dayKey: "2026-10-20",
    });

    const saved = await getSavedFoods();
    const remembered = saved.find((f) => f.name === "Street Chaat");
    expect(remembered).toBeDefined();
    expect(remembered?.confidence).toBeCloseTo(0.55, 4);
    expect(remembered?.provenance?.category).toBe("ai_estimate");

    const reusedDraft = savedFoodToDraft(remembered!);
    expect(reusedDraft.confidence).toBeCloseTo(0.55, 4);
    expect(reusedDraft.provenance?.category).toBe("ai_estimate");

    // Recipe source & version are persisted into diary entry when logged
    const recipe = await saveRecipe("My Curry", [estimated], 1);
    await logSavedMeal(recipe, "2026-10-20", new Date("2026-10-20T13:00:00Z"), {
      slot: "Lunch",
    });
    const meals = await getMealsForDate("2026-10-20");
    const loggedRecipe = meals.find((m) => m.name === "My Curry");
    expect(loggedRecipe?.confidence).toBeCloseTo(0.55, 4);
    expect(loggedRecipe?.provenance?.category).toBe("ai_estimate");
    expect(loggedRecipe?.recipeId).toBe(recipe.recipeGroupId);
    expect(loggedRecipe?.recipeVersion).toBe(1);
  });

  it("4. Adding food to a confirmed complete day reopens it as partial", async () => {
    await markDayComplete("2026-10-20");
    let statusMap = await getDayStatusMap();
    expect(resolveDiaryDayStatus(statusMap["2026-10-20"], 1)).toBe("complete");

    await saveDraft({
      items: [
        {
          name: "Banana",
          qty: "1 banana",
          calories: 105,
          protein: 1,
          carbs: 27,
          fat: 0.4,
          confidence: 0.85,
          multiplier: 1,
          source: "catalog",
        },
      ],
      slot: "Snacks",
      at: "16:00",
      dayKey: "2026-10-20",
    });

    statusMap = await getDayStatusMap();
    expect(resolveDiaryDayStatus(statusMap["2026-10-20"], 2)).toBe("partial");
  });

  it("5. Changing today's target (2000 -> 2500) preserves yesterday at 2000", () => {
    const initial = normalizeSettings({
      kcal: 2000,
      protein: 140,
      split: "45,25",
      cardioReturn: 0,
      weeklyRate: 0,
      fallbackWeightKg: 70,
      prefs: "",
      changeLog: [],
    });

    const changed = withChange(
      initial,
      { kcal: 2500 },
      "Bulk",
      new Date("2026-10-20T09:00:00Z"),
    );

    expect(getEffectiveTargetForDate(changed, "2026-10-19").kcal).toBe(2000);
    expect(getEffectiveTargetForDate(changed, "2026-10-20").kcal).toBe(2500);
  });

  it("5b. Lookup never applies a future target backwards as historical fact", () => {
    const settings = normalizeSettings({
      kcal: 2000,
      protein: 140,
      split: "45,25",
      cardioReturn: 0,
      weeklyRate: 0,
      fallbackWeightKg: 70,
      prefs: "",
      changeLog: [],
      targetHistory: [
        {
          effectiveDate: "2026-10-20",
          kcal: 2500,
          protein: 160,
          split: "45,25",
          cardioReturn: 0,
          weeklyRate: 0.25,
          recordedAt: "2026-10-20T09:00:00Z",
        },
      ],
    });

    const beforeHistory = getEffectiveTargetForDate(settings, "2026-10-15");
    expect(beforeHistory.fromHistory).toBe(false);
    expect(beforeHistory.kcal).toBe(2000);
  });
});
