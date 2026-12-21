import { confidenceOf } from "@/services/nourish/nutrition";
import { scaleAllNutrients } from "@/services/nourish/portion-math";
import { pickMicronutrients, type Meal } from "@/types/gymos";
import type { DraftItem } from "@/types/nourish";
import { dateKeyFromTimestamp, daysBetweenKeys } from "@/utils/date";

export type RankedUsualFood = {
  key: string;
  meal: Meal;
  count: number;
  lastTimestamp: string;
  pinned: boolean;
  reason: string;
};

function usualKeyOf(meal: Meal): string {
  return JSON.stringify([
    meal.name.trim().toLocaleLowerCase(),
    (meal.qty?.trim() || "1 serving").toLocaleLowerCase(),
  ]);
}

/**
 * Rank recent and frequent foods using simple local frequency and recency.
 * Supports pinning and hiding, and attaches a plain-language reason without
 * claiming intelligence the system does not have.
 */
export function rankUsualFoods(
  meals: readonly Meal[],
  dayKey: string,
  options?: {
    pinnedKeys?: ReadonlySet<string>;
    hiddenKeys?: ReadonlySet<string>;
    limit?: number;
    windowDays?: number;
  },
): RankedUsualFood[] {
  const pinnedKeys = options?.pinnedKeys ?? new Set<string>();
  const hiddenKeys = options?.hiddenKeys ?? new Set<string>();
  const limit = options?.limit ?? 8;
  const windowDays = options?.windowDays ?? 30;

  const groups = new Map<string, { meal: Meal; count: number; lastMs: number }>();

  for (const meal of meals) {
    const key = dateKeyFromTimestamp(meal.timestamp);
    if (!key || !meal.name.trim() || meal.foods?.length) continue;
    const age = daysBetweenKeys(key, dayKey);
    if (age < 0 || age >= windowDays) continue;
    if (
      ![meal.calories, meal.protein, meal.carbs, meal.fat].every(
        (value) => typeof value === "number" && Number.isFinite(value) && value >= 0,
      )
    ) {
      continue;
    }

    const groupKey = usualKeyOf(meal);
    if (hiddenKeys.has(groupKey)) continue;

    const ts = new Date(meal.timestamp).getTime();
    const existing = groups.get(groupKey);
    if (!existing) {
      groups.set(groupKey, { meal, count: 1, lastMs: ts });
    } else {
      existing.count += 1;
      if (ts > existing.lastMs) {
        existing.lastMs = ts;
        existing.meal = meal;
      }
    }
  }

  return [...groups.entries()]
    .map(([key, entry]): RankedUsualFood => {
      const pinned = pinnedKeys.has(key);
      const reason = pinned
        ? "Pinned"
        : entry.count >= 2
          ? `Logged ${entry.count}× recently`
          : "Logged recently";
      return {
        key,
        meal: entry.meal,
        count: entry.count,
        lastTimestamp: entry.meal.timestamp,
        pinned,
        reason,
      };
    })
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.count !== b.count) return b.count - a.count;
      return new Date(b.lastTimestamp).getTime() - new Date(a.lastTimestamp).getTime();
    })
    .slice(0, limit);
}

/**
 * Build a multi-add draft batch from selected recent/usual foods.
 * Lets the user adjust one item's multiplier (e.g. one less roti) before saving once.
 */
export function buildMultiAddDrafts(
  selections: readonly { meal: Meal; multiplier?: number }[],
): DraftItem[] {
  return selections
    .filter(({ multiplier = 1 }) => Number.isFinite(multiplier) && multiplier > 0)
    .map(({ meal, multiplier = 1 }) => {
      const base = recentFoodToDraft(meal);
      if (multiplier === 1) return base;
      const scaled = scaleAllNutrients(base, multiplier);
      return {
        ...base,
        ...scaled,
        multiplier: 1,
        qty: `${multiplier}× ${base.qty}`,
      };
    });
}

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

/** Reuse the confirmed portion, without re-estimating or increasing confidence.
 *  Preserves provenance, basis, recipe identity/version, and nutrient coverage. */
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
    ...(meal.provenance ? { provenance: meal.provenance } : {}),
    ...(meal.basis ? { basis: meal.basis } : {}),
    ...(meal.recipeId ? { recipeId: meal.recipeId } : {}),
    ...(typeof meal.recipeVersion === "number"
      ? { recipeVersion: meal.recipeVersion }
      : {}),
    ...(meal.nutrientCoverage
      ? { nutrientCoverage: meal.nutrientCoverage }
      : {}),
  };
}
