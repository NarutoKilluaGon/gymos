import { confidenceOf } from "@/services/nourish/nutrition";
import { pickMicronutrients, type Meal } from "@/types/gymos";
import type { DraftItem } from "@/types/nourish";
import { dateKeyFromTimestamp, daysBetweenKeys } from "@/utils/date";

/** Recent individual foods, latest portion first. Combined saved meals stay in Saved. */
export function recentFoods(meals: readonly Meal[], dayKey: string): Meal[] {
  const seen = new Set<string>();
  return [...meals]
    .filter((meal) => {
      const key = dateKeyFromTimestamp(meal.timestamp);
      if (!key || !meal.name.trim() || meal.foods?.length) return false;
      const age = daysBetweenKeys(key, dayKey);
      return age >= 0 && age < 30 &&
        [meal.calories, meal.protein, meal.carbs, meal.fat].every(
          (value) => typeof value === "number" && Number.isFinite(value) && value >= 0,
        );
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .filter((meal) => {
      const key = JSON.stringify([
        meal.name.trim().toLocaleLowerCase(),
        (meal.qty?.trim() || "1 serving").toLocaleLowerCase(),
      ]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}

/** Reuse the confirmed portion, without re-estimating or increasing confidence. */
export function recentFoodToDraft(meal: Meal): DraftItem {
  return {
    name: meal.name,
    qty: meal.qty?.trim() || "1 serving",
    calories: meal.calories!,
    protein: meal.protein!,
    carbs: meal.carbs!,
    fat: meal.fat!,
    ...pickMicronutrients(meal),
    confidence: Math.max(0, Math.min(1, confidenceOf(meal))),
    multiplier: 1,
    source: "recent",
    note: "From your previous log. Check the portion before saving.",
  };
}
