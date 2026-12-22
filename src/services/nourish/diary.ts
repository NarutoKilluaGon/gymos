import { computeMealTotals } from "@/services/meal-nutrition-math";
import {
  DEFAULT_SLOT_TIME,
  slotOfMeal,
  timeOfDay,
  slotForTime,
} from "@/services/nourish/slots";
import { scaleNutrients } from "@/services/nourish/nutrition";
import {
  addMeals,
  type MacroTotals,
  type MealPatch,
  type NewMeal,
} from "@/storage/repositories/meals";
import {
  addSavedFood,
  rememberFoods,
  replaceRecipe,
  type SavedFood,
} from "@/storage/repositories/saved-foods";
import { reopenDayAsPartial } from "@/storage/repositories/nourish-day-status";
import {
  NUTRIENT_KEYS,
  pickMicronutrients,
  type Meal,
  type MealFood,
  type MealSlot,
} from "@/types/gymos";
import type { DraftItem } from "@/types/nourish";
import { getTodayKey, timestampForKey } from "@/utils/date";

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Every numeric nutrient present on a record (unknown stays absent). */
export function nutritionOf(source: object): Partial<MacroTotals> {
  const out: Record<string, number> = {};
  const record = source as Record<string, unknown>;

  for (const key of NUTRIENT_KEYS) {
    const value = record[key];

    if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
    }
  }

  return out as Partial<MacroTotals>;
}

/** "2× 1 katori" style label once a portion has been scaled. */
export function scaledQty(qty: string | undefined, factor: number): string {
  const base = qty?.trim() || "1 serving";

  return factor === 1 ? base : `${factor}× ${base}`;
}

/** When a new entry is timestamped: the chosen clock time, else the
 *  section's usual time so it still lands in the right place. */
export function entryTimestamp(
  dayKey: string,
  at: string | null,
  slot: MealSlot,
): string {
  return timestampForKey(dayKey, at ?? DEFAULT_SLOT_TIME[slot]);
}

export function draftToNewMeal(
  item: DraftItem,
  slot: MealSlot,
  timestamp: string,
): NewMeal {
  const scaled = scaleNutrients(
    {
      calories: item.calories,
      protein: item.protein,
      carbs: item.carbs,
      fat: item.fat,
      ...pickMicronutrients(item),
    },
    item.multiplier,
  );

  return {
    name: item.name,
    macros: scaled,
    slot,
    qty: scaledQty(item.qty, item.multiplier),
    confidence: item.confidence,
    timestamp,
    ...(item.provenance ? { provenance: item.provenance } : {}),
    ...(item.basis ? { basis: item.basis } : {}),
    ...(item.recipeId ? { recipeId: item.recipeId } : {}),
    ...(typeof item.recipeVersion === "number"
      ? { recipeVersion: item.recipeVersion }
      : {}),
    ...(item.nutrientCoverage
      ? { nutrientCoverage: item.nutrientCoverage }
      : {}),
  };
}

/** Save confirmed items as diary entries and remember them as usual
 *  foods. Entries are written first; remembering is best-effort so a
 *  failure there never loses the log. Any food addition reopens the day
 *  as partial until the user confirms it complete again. */
export async function saveDraft(input: {
  items: readonly DraftItem[];
  slot: MealSlot;
  /** "HH:MM", or null for a day with no clock time. */
  at: string | null;
  dayKey: string;
}): Promise<Meal[]> {
  const timestamp = entryTimestamp(input.dayKey, input.at, input.slot);
  const saved = await addMeals(
    input.items.map((item) => draftToNewMeal(item, input.slot, timestamp)),
  );
  await reopenDayAsPartial(input.dayKey).catch(() => undefined);

  try {
    await rememberFoods(
      input.items.map((item) => {
        const scaled = scaleNutrients(
          {
            calories: item.calories,
            protein: item.protein,
            carbs: item.carbs,
            fat: item.fat,
            ...pickMicronutrients(item),
          },
          item.multiplier,
        );

        return {
          name: item.name,
          qty: scaledQty(item.qty, item.multiplier),
          ...scaled,
          confidence: item.confidence,
          ...(item.provenance ? { provenance: item.provenance } : {}),
          ...(item.basis ? { basis: item.basis } : {}),
          ...(item.recipeId ? { recipeGroupId: item.recipeId } : {}),
          ...(typeof item.recipeVersion === "number"
            ? { recipeVersion: item.recipeVersion }
            : {}),
          ...(item.nutrientCoverage
            ? { nutrientCoverage: item.nutrientCoverage }
            : {}),
        };
      }),
    );
  } catch {
    // The entries are already saved.
  }

  return saved;
}

/** Patch that scales an entry's whole portion and optionally moves or edits it. */
export function scaleEntryPatch(
  meal: Meal,
  options: {
    factor: number;
    slot: MealSlot;
    /** "HH:MM" to set, or empty/undefined to leave the time alone. */
    at?: string;
    dayKey: string;
    macros?: Partial<MacroTotals>;
    name?: string;
    qty?: string;
  },
): MealPatch {
  let macros = options.macros;
  if (!macros) {
    macros =
      options.factor === 1
        ? undefined
        : scaleNutrients(nutritionOf(meal), options.factor);
  }

  const qty =
    options.qty !== undefined
      ? options.qty
      : options.factor !== 1
        ? scaledQty(meal.qty, options.factor)
        : undefined;

  return {
    ...(options.name ? { name: options.name } : {}),
    ...(macros ? { macros } : {}),
    ...(qty !== undefined ? { qty } : {}),
    slot: options.slot,
    ...(options.at
      ? { timestamp: timestampForKey(options.dayKey, options.at) }
      : {}),
  };
}

export type RepeatMealPreviewItem = {
  meal: Meal;
  destinationDayKey: string;
  slot: MealSlot;
  qty: string;
  isPossibleDuplicate: boolean;
};

/**
 * Preview copying selected meals to `toKey`.
 * Shows destination day, quantities, and possible duplicates.
 * Never marks the destination day complete.
 */
export function previewRepeatDayMeals(
  sourceMeals: readonly Meal[],
  existingDestinationMeals: readonly Meal[],
  toKey: string,
): RepeatMealPreviewItem[] {
  const existingKeys = new Set(
    existingDestinationMeals.map((m) =>
      `${m.name.trim().toLocaleLowerCase()}|${slotOfMeal(m)}`,
    ),
  );

  return sourceMeals.map((meal) => {
    const slot = slotOfMeal(meal);
    const dupKey = `${meal.name.trim().toLocaleLowerCase()}|${slot}`;
    return {
      meal,
      destinationDayKey: toKey,
      slot,
      qty: meal.qty ?? "1 serving",
      isPossibleDuplicate: existingKeys.has(dupKey),
    };
  });
}

/**
 * Copy only selected meals to another day, preserving slots and confidence.
 * Explicitly reopens/leaves the destination day as `partial` (never marks it complete).
 */
export async function copySelectedMeals(
  selectedMeals: readonly Meal[],
  toKey: string,
): Promise<Meal[]> {
  if (selectedMeals.length === 0) return [];
  const created = await repeatDay(selectedMeals, toKey);
  await reopenDayAsPartial(toKey).catch(() => undefined);
  return created;
}

/**
 * Save a personal household portion (e.g. "My katori") for future logging.
 * Stores known grams/ml when provided, otherwise marks it as an estimated serving.
 * Editing a personal portion affects future uses only — never past diary entries.
 */
export async function savePersonalPortion(input: {
  name: string;
  label: string;
  servingMassG?: number;
  servingVolumeMl?: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  confidence?: number;
}): Promise<SavedFood> {
  const hasMeasure =
    (typeof input.servingMassG === "number" && input.servingMassG > 0) ||
    (typeof input.servingVolumeMl === "number" && input.servingVolumeMl > 0);

  return addSavedFood(
    input.name.trim(),
    {
      calories: input.calories,
      protein: input.protein,
      carbs: input.carbs,
      fat: input.fat,
    },
    undefined,
    {
      qty: input.label.trim() || "1 serving",
      basis: {
        kind: "per_serving",
        label: input.label.trim() || "1 serving",
        ...(input.servingMassG ? { servingMassG: input.servingMassG } : {}),
        ...(input.servingVolumeMl
          ? { servingVolumeMl: input.servingVolumeMl }
          : {}),
      },
      confidence: input.confidence ?? (hasMeasure ? 0.85 : 0.6),
      provenance: {
        category: "user_entered",
        portionQuality: hasMeasure ? "measured_serving" : "user_estimate",
      },
    },
  );
}

/** Copy one day's entries onto another day, keeping slots and times. */
export async function repeatDay(
  sourceMeals: readonly Meal[],
  toKey: string,
): Promise<Meal[]> {
  const inputs: NewMeal[] = sourceMeals.map((meal) => {
    const slot = slotOfMeal(meal);

    return {
      name: meal.name,
      macros: nutritionOf(meal),
      slot,
      ...(meal.qty ? { qty: meal.qty } : {}),
      ...(typeof meal.confidence === "number"
        ? { confidence: meal.confidence }
        : {}),
      ...(meal.provenance ? { provenance: meal.provenance } : {}),
      ...(meal.basis ? { basis: meal.basis } : {}),
      ...(meal.recipeId ? { recipeId: meal.recipeId } : {}),
      ...(typeof meal.recipeVersion === "number"
        ? { recipeVersion: meal.recipeVersion }
        : {}),
      ...(meal.nutrientCoverage
        ? { nutrientCoverage: meal.nutrientCoverage }
        : {}),
      timestamp: timestampForKey(
        toKey,
        timeOfDay(meal.timestamp) ?? DEFAULT_SLOT_TIME[slot],
      ),
    };
  });

  return addMeals(inputs);
}

function mealFoodOf(meal: Meal): MealFood {
  return {
    name: meal.name,
    ...(meal.qty ? { qty: meal.qty } : {}),
    ...(typeof meal.confidence === "number"
      ? { confidence: meal.confidence }
      : {}),
    calories: meal.calories ?? 0,
    protein: meal.protein ?? 0,
    carbs: meal.carbs ?? 0,
    fat: meal.fat ?? 0,
    ...pickMicronutrients(meal),
  };
}

/** Save one section's entries as a one-tap meal. */
export async function saveSlotAsMeal(
  meals: readonly Meal[],
  slot: MealSlot,
): Promise<SavedFood | null> {
  if (meals.length === 0) return null;

  const foods = meals.map(mealFoodOf);

  return addSavedFood(
    `Usual ${slot.toLowerCase()}`,
    computeMealTotals(foods),
    foods,
    { slot },
  );
}

/** Log a saved meal, food, or recipe on a day, as diary entries. */
export async function logSavedMeal(
  saved: SavedFood,
  dayKey: string,
  now: Date = new Date(),
  options?: {
    slot?: MealSlot;
    servingsMultiplier?: number;
  },
): Promise<Meal[]> {
  const mult =
    options?.servingsMultiplier !== undefined &&
    Number.isFinite(options.servingsMultiplier) &&
    options.servingsMultiplier > 0
      ? options.servingsMultiplier
      : 1;
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const slot = options?.slot ?? saved.slot ?? slotForTime(hm);
  const timestamp =
    dayKey === getTodayKey()
      ? now.toISOString()
      : entryTimestamp(dayKey, null, slot);

  const isMeal = saved.foods !== undefined && saved.foods.length > 0;

  if (isMeal) {
    return addMeals(
      saved.foods!.map((food) => ({
        name: food.name,
        macros: mult !== 1 ? scaleNutrients(nutritionOf(food), mult) : nutritionOf(food),
        slot,
        ...(food.qty
          ? { qty: mult !== 1 ? `${mult}× ${food.qty}` : food.qty }
          : {}),
        ...(typeof food.confidence === "number"
          ? { confidence: food.confidence }
          : {}),
        timestamp,
      })),
    );
  }

  // Single food or recipe
  const portionSuffix =
    mult === 0.5
      ? " (½ serving)"
      : mult === 1.5
        ? " (1½ servings)"
        : mult !== 1
          ? ` (${mult} servings)`
          : "";
  const qty = saved.qty
    ? `${saved.qty}${portionSuffix}`
    : mult !== 1
      ? `${mult} servings`
      : undefined;

  const recipeId = saved.recipe
    ? (saved.recipeGroupId ?? saved.id)
    : undefined;

  const created = await addMeals([
    {
      name: saved.name,
      macros: scaleNutrients(
        {
          calories: saved.calories ?? 0,
          protein: saved.protein ?? 0,
          carbs: saved.carbs ?? 0,
          fat: saved.fat ?? 0,
          ...pickMicronutrients(saved),
        },
        mult,
      ),
      slot,
      ...(qty ? { qty } : {}),
      // Preserve saved confidence, provenance, basis, recipe reference & coverage;
      // never upgrade an estimate to 0.9.
      ...(typeof saved.confidence === "number" && Number.isFinite(saved.confidence)
        ? { confidence: saved.confidence }
        : {}),
      ...(saved.provenance ? { provenance: saved.provenance } : {}),
      ...(saved.basis ? { basis: saved.basis } : {}),
      ...(recipeId ? { recipeId } : {}),
      ...(typeof saved.recipeVersion === "number"
        ? { recipeVersion: saved.recipeVersion }
        : {}),
      ...(saved.nutrientCoverage
        ? { nutrientCoverage: saved.nutrientCoverage }
        : {}),
      timestamp,
    },
  ]);
  await reopenDayAsPartial(dayKey).catch(() => undefined);
  return created;
}

/** Per-serving nutrition for a recipe's resolved ingredients. */
export function recipePerServing(
  items: readonly DraftItem[],
  servings: number,
): Omit<DraftItem, "name" | "qty" | "multiplier" | "source"> & {
  provenance: {
    category: "recipe_calculation" | "ai_estimate";
    assumptions?: string[];
    portionQuality: "user_estimate" | "unknown";
  };
  nutrientCoverage: Partial<Record<import("@/types/gymos").MicronutrientKey, "known" | "unknown" | "partial">>;
} {
  const safeServings = servings > 0 ? servings : 1;
  const totals = computeMealTotals(
    items.map((item) => ({
      name: item.name,
      ...scaleNutrients(
        {
          calories: item.calories,
          protein: item.protein,
          carbs: item.carbs,
          fat: item.fat,
          ...pickMicronutrients(item),
        },
        item.multiplier,
      ),
    })),
  );
  const perServing: Record<string, number> = {};

  for (const key of NUTRIENT_KEYS) {
    const value = totals[key];

    if (typeof value === "number") {
      perServing[key] = round2(value / safeServings);
    }
  }

  // Track nutrient coverage per micronutrient across ingredients (never turn missing into 0).
  const nutrientCoverage: Partial<Record<import("@/types/gymos").MicronutrientKey, "known" | "unknown" | "partial">> = {};
  for (const key of NUTRIENT_KEYS) {
    if (key === "calories" || key === "protein" || key === "carbs" || key === "fat") continue;
    const presentCount = items.filter(
      (item) => typeof item[key] === "number" && Number.isFinite(item[key]),
    ).length;
    if (presentCount === 0) {
      nutrientCoverage[key] = "unknown";
    } else if (presentCount < items.length) {
      nutrientCoverage[key] = "partial";
    } else {
      nutrientCoverage[key] = "known";
    }
  }

  const hasEstimatedIngredient = items.some(
    (item) => item.source === "ai" || item.confidence < 0.8,
  );
  const minConfidence =
    items.length > 0
      ? Math.min(0.85, ...items.map((item) => item.confidence))
      : 0;

  return {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    ...perServing,
    confidence: minConfidence,
    provenance: {
      category: hasEstimatedIngredient ? "ai_estimate" : "recipe_calculation",
      ...(hasEstimatedIngredient
        ? { assumptions: ["Estimated recipe (contains estimated ingredients)"] }
        : {}),
      portionQuality: "unknown",
    },
    nutrientCoverage,
  };
}

/** Save (or replace) a recipe as a versioned per-serving saved food with
 *  ingredients, derived confidence, provenance, and nutrient coverage preserved. */
export async function saveRecipe(
  name: string,
  items: readonly DraftItem[],
  servings: number,
  options?: { cookedWeightG?: number },
): Promise<SavedFood> {
  const { confidence, provenance, nutrientCoverage, ...nutrition } =
    recipePerServing(items, servings);

  // One atomic repository operation: a failed save keeps the old recipe.
  return replaceRecipe(name, nutrition, items, servings, {
    confidence,
    provenance,
    nutrientCoverage,
    ...(options?.cookedWeightG !== undefined && options.cookedWeightG > 0
      ? {
          cookedWeightG: options.cookedWeightG,
          basis: {
            kind: "per_serving",
            servingMassG:
              servings > 0 ? options.cookedWeightG / servings : options.cookedWeightG,
            label: "1 serving (cooked)",
            state: "cooked",
          },
        }
      : {}),
  });
}

