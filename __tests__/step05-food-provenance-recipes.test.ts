import AsyncStorage from "@react-native-async-storage/async-storage";

import { getFoodProvenance } from "@/services/data-contract";
import { logSavedMeal, recipePerServing, saveRecipe } from "@/services/nourish/diary";
import { qualitativeUncertainty, sourceDisplayLabel } from "@/services/nourish/nutrition";
import { savedFoodToDraft } from "@/services/nourish/resolve-log";
import { getMealsForDate } from "@/storage/repositories/meals";
import type { DraftItem } from "@/types/nourish";

describe("Step 05: Honest food sources & versioned recipes", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("keeps an estimated curry estimated across save, reuse, and logging (never upgraded to 0.9)", async () => {
    const aiIngredient: DraftItem = {
      name: "Restaurant Curry",
      qty: "1 bowl",
      calories: 360,
      protein: 14,
      carbs: 32,
      fat: 20,
      confidence: 0.55,
      multiplier: 1,
      source: "ai",
    };

    const recipe = await saveRecipe("My curry", [aiIngredient], 1, {
      cookedWeightG: 900,
    });

    expect(recipe.confidence).toBeCloseTo(0.55, 4);
    expect(recipe.provenance?.category).toBe("ai_estimate");
    expect(recipe.recipeVersion).toBe(1);
    expect(recipe.cookedWeightG).toBe(900);
    expect(recipe.basis?.servingMassG).toBe(900);
    expect(sourceDisplayLabel(recipe.provenance)).toBe("Estimated");

    // Draft reuse preserves low confidence
    const draft = savedFoodToDraft(recipe);
    expect(draft.confidence).toBeCloseTo(0.55, 4);

    // Logging does NOT upgrade confidence to 0.9
    await logSavedMeal(recipe, "2026-10-15", new Date("2026-10-15T13:00:00Z"), {
      slot: "Lunch",
    });
    const meals = await getMealsForDate("2026-10-15");
    expect(meals).toHaveLength(1);
    expect(meals[0].confidence).toBeCloseTo(0.55, 4);
    expect(meals[0].calories).toBe(360);
  });

  it("creates a new recipe version on edit without changing a previous day's logged calories", async () => {
    const v1Ing: DraftItem = {
      name: "Estimated Dal",
      qty: "1 bowl",
      calories: 300,
      protein: 12,
      carbs: 40,
      fat: 10,
      confidence: 0.6,
      multiplier: 1,
      source: "ai",
    };
    const v1 = await saveRecipe("Home Dal", [v1Ing], 1);
    await logSavedMeal(v1, "2026-10-14", new Date("2026-10-14T20:00:00Z"), {
      slot: "Dinner",
    });

    const v2Ing: DraftItem = {
      name: "Weighed Dal",
      qty: "200 g",
      calories: 220,
      protein: 15,
      carbs: 34,
      fat: 3,
      confidence: 0.9,
      multiplier: 1,
      source: "catalog",
    };
    const v2 = await saveRecipe("Home Dal", [v2Ing], 1);

    expect(v2.recipeGroupId).toBe(v1.recipeGroupId);
    expect(v2.recipeVersion).toBe(2);
    expect(v2.provenance?.category).toBe("recipe_calculation");

    // Previous day's meal retains its eaten snapshot (300 kcal, confidence 0.6)
    const oldMeals = await getMealsForDate("2026-10-14");
    expect(oldMeals[0].calories).toBe(300);
    expect(oldMeals[0].confidence).toBeCloseTo(0.6, 4);
  });

  it("marks missing ingredient micronutrients as partial/unknown coverage, never complete zero", () => {
    const withIron: DraftItem = {
      name: "Spinach",
      qty: "100 g",
      calories: 23,
      protein: 3,
      carbs: 4,
      fat: 0.4,
      iron: 2.7,
      confidence: 0.9,
      multiplier: 1,
      source: "catalog",
    };
    const withoutIron: DraftItem = {
      name: "Mystery Sauce",
      qty: "30 g",
      calories: 50,
      protein: 0,
      carbs: 5,
      fat: 3,
      confidence: 0.5,
      multiplier: 1,
      source: "ai",
    };

    const result = recipePerServing([withIron, withoutIron], 1);
    expect(result.nutrientCoverage.iron).toBe("partial");
    expect(result.nutrientCoverage.vitaminD).toBe("unknown");
  });

  it("legacy provenance reads as Unknown and qualitative uncertainty avoids false precision", () => {
    expect(sourceDisplayLabel(getFoodProvenance({}))).toBe("Unknown");
    expect(
      sourceDisplayLabel({ category: "food_database", portionQuality: "user_estimate" }),
    ).toBe("Food database · Estimated portion");
    expect(qualitativeUncertainty(0.9)).toBe("sourced");
    expect(qualitativeUncertainty(0.6)).toBe("estimated");
    expect(qualitativeUncertainty(0.3)).toBe("rough estimate");
    expect(qualitativeUncertainty(undefined)).toBe("unknown");
  });
});
