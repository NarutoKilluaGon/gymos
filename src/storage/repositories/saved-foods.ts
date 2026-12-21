import {
  getStorage,
  setStorage,
} from "@/storage/storage";
import { createMutex } from "@/storage/mutex";
import { normalizeFoodName, normalizeUnit } from "@/services/food-db";
import { parseLeadingQuantity } from "@/services/meal-description-parsing";
import { computeMealTotals } from "@/services/meal-nutrition-math";
import type {
  FoodProvenance,
  ID,
  Meal,
  MealFood,
  MealSlot,
  Micronutrients,
  NutrientCoverageMap,
  NutritionBasis,
  Timestamp,
} from "@/types/gymos";
import { NUTRIENT_KEYS, pickMicronutrients } from "@/types/gymos";
import type { DraftItem } from "@/types/nourish";
import { createId } from "@/utils/id";

const SAVED_FOODS_KEY = "@gymos/saved-foods";
const savedFoodsMutex = createMutex();

async function readSavedFoodsUnlocked(): Promise<SavedFood[]> {
  const stored = await getStorage<SavedFood[]>(SAVED_FOODS_KEY);

  return Array.isArray(stored) ? stored : [];
}

/**
 * One reusable entry. Three kinds share the record:
 *  - a food (no `foods`): remembered automatically every time the user
 *    confirms one, so the next log of it reuses THEIR portion and numbers
 *  - a saved meal (`foods` non-empty): a set of entries logged together
 *  - a recipe (`recipe: true`): a per-serving food built from ingredients
 * Every field added for the diary is optional, so entries saved before it
 * load unchanged.
 */
export type SavedFood = {
  id: ID;
  name: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  /** Complete reusable breakdown when this entry is a saved MEAL. */
  foods?: MealFood[];
  /** Portion the numbers describe ("2 rotis"). */
  qty?: string;
  /** Times this food has been confirmed; drives "usual foods" ordering. */
  uses?: number;
  lastUsedAt?: Timestamp;
  /** Diary section a saved meal belongs to. */
  slot?: MealSlot;
  /** A per-serving food computed from a recipe's ingredients. */
  recipe?: boolean;
  ingredients?: DraftItem[];
  servings?: number;
  /** Additive v2: provenance, nutrition basis, recipe versioning & cooked weight. */
  provenance?: FoodProvenance;
  basis?: NutritionBasis;
  confidence?: number;
  recipeGroupId?: ID;
  recipeVersion?: number;
  cookedWeightG?: number;
  nutrientCoverage?: NutrientCoverageMap;
  /** Personal household portion (e.g. "My katori"). */
  pinned?: boolean;
  hidden?: boolean;
  /** Most recently logged display portion (never overwrites the nutrient base). */
  lastPortionQty?: string;
  createdAt: Timestamp;
  archived?: boolean;
} & Micronutrients;

export async function getSavedFoods(): Promise<SavedFood[]> {
  return savedFoodsMutex.runExclusive(readSavedFoodsUnlocked);
}

/** True when a saved entry carries a reusable meal breakdown. */
export function isSavedMeal(saved: SavedFood): boolean {
  return saved.foods !== undefined && saved.foods.length > 0;
}

export type SavedFoodExtras = {
  qty?: string;
  slot?: MealSlot;
  recipe?: boolean;
  ingredients?: DraftItem[];
  servings?: number;
  provenance?: FoodProvenance;
  basis?: NutritionBasis;
  confidence?: number;
  recipeGroupId?: ID;
  recipeVersion?: number;
  cookedWeightG?: number;
  nutrientCoverage?: NutrientCoverageMap;
};

/**
 * Store a reusable entry explicitly (the user asked to save it). Without
 * `foods` this is an individual food; with a non-empty breakdown it is a
 * saved meal.
 */
export async function addSavedFood(
  name: string,
  macros?: Partial<
    Pick<SavedFood, "calories" | "protein" | "carbs" | "fat">
  > &
    Micronutrients,
  foods?: MealFood[],
  extras?: SavedFoodExtras,
): Promise<SavedFood> {
  return savedFoodsMutex.runExclusive(async () => {
    const existing = await readSavedFoodsUnlocked();

    const food: SavedFood = {
      id: createId(),
      name,
      ...macros,
      ...(foods && foods.length > 0 ? { foods } : {}),
      ...extras,
      createdAt: new Date().toISOString(),
    };

    existing.push(food);

    await setStorage(SAVED_FOODS_KEY, existing);

    return food;
  });
}

/**
 * Save a recipe, replacing every existing recipe with the same normalized
 * name ("Rajma" and "rajma" are one recipe). The whole replacement is one
 * locked read-modify-write with a single persisted write: if that write
 * fails nothing changes (the old recipe survives), overlapping calls
 * serialize (exactly one matching recipe remains), and no reader can see
 * the list with the recipe missing. Duplicates already stored under the
 * name collapse into the replacement. Saved meals, plain foods and
 * differently named recipes are never touched.
 *
 * The replacement is a new entry (new id, new createdAt), as before.
 */
export async function replaceRecipe(
  name: string,
  macros?: Partial<
    Pick<SavedFood, "calories" | "protein" | "carbs" | "fat">
  > &
    Micronutrients,
  ingredients?: readonly DraftItem[],
  servings?: number,
  extras?: {
    confidence?: number;
    provenance?: FoodProvenance;
    basis?: NutritionBasis;
    cookedWeightG?: number;
    nutrientCoverage?: NutrientCoverageMap;
  },
): Promise<SavedFood> {
  return savedFoodsMutex.runExclusive(async () => {
    const existing = await readSavedFoodsUnlocked();
    const key = normalizeFoodName(name);
    const previous = existing.find(
      (entry) => entry.recipe && normalizeFoodName(entry.name) === key,
    );

    const recipeGroupId = previous?.recipeGroupId ?? previous?.id ?? createId();
    const recipeVersion = previous ? (previous.recipeVersion ?? 1) + 1 : 1;

    const recipe: SavedFood = {
      id: createId(),
      name,
      ...macros,
      qty: "1 serving",
      recipe: true,
      recipeGroupId,
      recipeVersion,
      ...(ingredients && ingredients.length > 0
        ? { ingredients: [...ingredients] }
        : {}),
      ...(servings !== undefined ? { servings } : {}),
      ...(extras?.confidence !== undefined
        ? { confidence: extras.confidence }
        : {}),
      ...(extras?.provenance ? { provenance: extras.provenance } : {}),
      ...(extras?.basis ? { basis: extras.basis } : {}),
      ...(extras?.cookedWeightG !== undefined
        ? { cookedWeightG: extras.cookedWeightG }
        : {}),
      ...(extras?.nutrientCoverage
        ? { nutrientCoverage: extras.nutrientCoverage }
        : {}),
      createdAt: new Date().toISOString(),
    };

    await setStorage(SAVED_FOODS_KEY, [
      ...existing.filter(
        (entry) => !(entry.recipe && normalizeFoodName(entry.name) === key),
      ),
      recipe,
    ]);

    return recipe;
  });
}

export type RememberedFood = {
  name: string;
  qty: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  confidence?: number;
  provenance?: FoodProvenance;
  basis?: NutritionBasis;
  recipeGroupId?: ID;
  recipeVersion?: number;
  nutrientCoverage?: NutrientCoverageMap;
} & Micronutrients;

/**
 * Remember foods the user just confirmed. Matching is by normalized name
 * (so "Rotis" and "roti" are one food): an existing individual food has
 * its numbers refreshed to the latest confirmed portion and its use count
 * bumped; a new one is added. Saved meals and recipes are never touched.
 * One read-modify-write for the whole batch.
 */
export async function rememberFoods(
  foods: readonly RememberedFood[],
): Promise<void> {
  if (foods.length === 0) {
    return;
  }

  await savedFoodsMutex.runExclusive(async () => {
    const existing = await readSavedFoodsUnlocked();
    const now = new Date().toISOString();

    for (const food of foods) {
      const key = normalizeFoodName(food.name);

      if (!key) continue;

      const index = existing.findIndex(
        (entry) =>
          !isSavedMeal(entry) &&
          !entry.recipe &&
          normalizeFoodName(entry.name) === key,
      );
      const current = index === -1 ? undefined : existing[index];
      const nutrition: Record<string, number> = {};

      for (const nutrient of NUTRIENT_KEYS) {
        const value = (food as Record<string, unknown>)[nutrient];

        if (typeof value === "number" && Number.isFinite(value)) {
          nutrition[nutrient] = value;
        }
      }

      const currentHasExplicitBase =
        current?.basis !== undefined &&
        (current.basis.kind === "per_100g" ||
          current.basis.kind === "per_100ml" ||
          current.basis.kind === "per_serving");

      // R01: NEVER overwrite an explicit nutrition base (e.g. 300 kcal / 100 g)
      // with a scaled diary total (e.g. 450 kcal for 150 g). Only update usage
      // count, timestamp, and preferred last portion label.
      if (current && currentHasExplicitBase) {
        existing[index] = {
          ...current,
          uses: (current.uses ?? 0) + 1,
          lastUsedAt: now,
          lastPortionQty: food.qty,
        };
        continue;
      }

      const nextConfidence =
        typeof food.confidence === "number" && Number.isFinite(food.confidence)
          ? food.confidence
          : current?.confidence;

      // R10: Start from identity fields only (never inherit stale unknown
      // micronutrients like old `iron` when the new entry omits them).
      const next: SavedFood = {
        id: current?.id ?? createId(),
        createdAt: current?.createdAt ?? now,
        name: current?.name ?? food.name,
        ...(current?.slot ? { slot: current.slot } : {}),
        ...(current?.pinned ? { pinned: true } : {}),
        ...(current?.hidden ? { hidden: true } : {}),
        ...nutrition,
        qty: food.qty,
        lastPortionQty: food.qty,
        ...(nextConfidence !== undefined ? { confidence: nextConfidence } : {}),
        ...(food.provenance ? { provenance: food.provenance } : {}),
        ...(food.basis ? { basis: food.basis } : {}),
        ...(food.recipeGroupId ? { recipeGroupId: food.recipeGroupId } : {}),
        ...(food.recipeVersion !== undefined
          ? { recipeVersion: food.recipeVersion }
          : {}),
        ...(food.nutrientCoverage
          ? { nutrientCoverage: food.nutrientCoverage }
          : {}),
        uses: (current?.uses ?? 0) + 1,
        lastUsedAt: now,
      };

      if (current) existing[index] = next;
      else existing.push(next);
    }

    await setStorage(SAVED_FOODS_KEY, existing);
  });
}

export async function deleteSavedFood(
  id: string,
): Promise<void> {
  await savedFoodsMutex.runExclusive(async () => {
    const foods = await readSavedFoodsUnlocked();

    await setStorage(
      SAVED_FOODS_KEY,
      foods.filter((f) => f.id !== id),
    );
  });
}

export async function restoreSavedFood(
  food: SavedFood,
  index?: number,
): Promise<void> {
  await savedFoodsMutex.runExclusive(async () => {
    const foods = await readSavedFoodsUnlocked();
    if (!foods.some((f) => f.id === food.id)) {
      if (typeof index === "number" && index >= 0 && index <= foods.length) {
        foods.splice(index, 0, food);
      } else {
        foods.push(food);
      }
      await setStorage(SAVED_FOODS_KEY, foods);
    }
  });
}

export async function updateSavedFood(
  id: ID,
  patch: Partial<SavedFood>,
): Promise<SavedFood | null> {
  return savedFoodsMutex.runExclusive(async () => {
    const foods = await readSavedFoodsUnlocked();
    const idx = foods.findIndex((f) => f.id === id);
    if (idx === -1) return null;
    const updated: SavedFood = {
      ...foods[idx],
      ...patch,
      id: foods[idx].id,
    };
    foods[idx] = updated;
    await setStorage(SAVED_FOODS_KEY, foods);
    return updated;
  });
}

export async function archiveSavedFood(id: ID): Promise<SavedFood | null> {
  return updateSavedFood(id, { archived: true });
}

export async function unarchiveSavedFood(id: ID): Promise<SavedFood | null> {
  return updateSavedFood(id, { archived: false });
}

/**
 * Extract normalized unit from a portion quantity string ("100 g" → "g", "1 bowl" → "bowl").
 */
export function extractFoodUnit(qty?: string): string {
  if (!qty) return "";
  const parsed = parseLeadingQuantity(qty);
  if (parsed.unit) return normalizeUnit(parsed.unit);
  return normalizeUnit(qty);
}

/**
 * Check if an identical individual food item exists in Saved foods,
 * matching by normalized name and normalized unit.
 */
export function isItemSaved(
  item: { name: string; qty?: string },
  savedFoods?: readonly SavedFood[] | null,
): boolean {
  if (!savedFoods || savedFoods.length === 0) return false;
  const targetName = normalizeFoodName(item.name);
  if (!targetName) return false;
  const targetUnit = extractFoodUnit(item.qty);

  return savedFoods.some((saved) => {
    if (isSavedMeal(saved) || saved.recipe) return false;
    const savedName = normalizeFoodName(saved.name);
    if (savedName !== targetName) return false;
    const savedUnit = extractFoodUnit(saved.qty);
    return targetUnit === savedUnit;
  });
}

function mealFoodOf(meal: Meal): MealFood {
  return {
    name: meal.name,
    qty: meal.qty,
    calories: meal.calories ?? 0,
    protein: meal.protein ?? 0,
    carbs: meal.carbs ?? 0,
    fat: meal.fat ?? 0,
    ...pickMicronutrients(meal),
  };
}

/**
 * Save a meal with its breakdown of items, and also upsert each individual
 * item into Saved foods, deduped by normalised name+unit, never overwriting
 * user-edited saved foods.
 */
export async function saveMealWithItems(
  mealName: string,
  meals: readonly Meal[],
  slot?: MealSlot,
): Promise<SavedFood | null> {
  if (meals.length === 0) return null;

  return savedFoodsMutex.runExclusive(async () => {
    const snapshot = await readSavedFoodsUnlocked();
    const existing = [...snapshot];
    const now = new Date().toISOString();

    const foods: MealFood[] = meals.map(mealFoodOf);
    const mealTotals = computeMealTotals(foods);

    // 1. Create the saved meal entry
    const savedMeal: SavedFood = {
      id: createId(),
      name: mealName.trim(),
      ...mealTotals,
      foods,
      slot,
      createdAt: now,
    };
    existing.push(savedMeal);

    // 2. Upsert each individual item into Saved foods:
    // Deduped by normalised name+unit, NEVER overwriting user-edited saved foods.
    const seenBatchKeys = new Set<string>();

    for (const meal of meals) {
      const normName = normalizeFoodName(meal.name);
      if (!normName) continue;

      const normUnit = extractFoodUnit(meal.qty);
      const batchKey = `${normName}|${normUnit}`;
      if (seenBatchKeys.has(batchKey)) continue;
      seenBatchKeys.add(batchKey);

      // Check if an individual saved food already exists matching normalized name + unit
      const alreadyExists = existing.some(
        (entry) =>
          !isSavedMeal(entry) &&
          !entry.recipe &&
          normalizeFoodName(entry.name) === normName &&
          extractFoodUnit(entry.qty) === normUnit,
      );

      // If it already exists, NEVER overwrite user-edited saved foods!
      if (alreadyExists) {
        continue;
      }

      // If not, add it as a new individual saved food
      const itemFood: SavedFood = {
        id: createId(),
        name: meal.name,
        qty: meal.qty ?? "1 serving",
        calories: meal.calories ?? 0,
        protein: meal.protein ?? 0,
        carbs: meal.carbs ?? 0,
        fat: meal.fat ?? 0,
        ...pickMicronutrients(meal),
        createdAt: now,
      };
      existing.push(itemFood);
    }

    try {
      await setStorage(SAVED_FOODS_KEY, existing);
      return savedMeal;
    } catch (err) {
      // All-or-nothing: roll back to snapshot on storage write failure
      await setStorage(SAVED_FOODS_KEY, snapshot).catch(() => {});
      throw err;
    }
  });
}

