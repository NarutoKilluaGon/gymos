/**
 * Shared sanity & Atwater 4-4-9 validation for all manual food entries
 * across Today (ManualForm, EditForm), Check before saving (FoodItemCard),
 * and Kitchen (New Food, Recipe manual numbers).
 */

export const MAX_ITEM_KCAL = 5000;
export const MAX_ITEM_PROTEIN_G = 300;
export const MAX_ITEM_CARBS_G = 600;
export const MAX_ITEM_FAT_G = 300;

export const WARN_ITEM_KCAL = 1800;
export const WARN_ITEM_PROTEIN_G = 120;
export const WARN_ITEM_FAT_G = 100;

export type FoodMacroValidationResult = {
  ok: boolean;
  /** Blocking error message when values are physically implausible or invalid. */
  error?: string;
  /** Non-blocking heads-up (e.g. high single serving or Atwater mismatch). */
  warning?: string;
  /** Implied calories from 4·P + 4·C + 9·F. */
  expectedCalories: number;
  /** Absolute % mismatch vs expected calories (0 when both are 0). */
  variancePct: number;
};

export function expectedAtwaterCalories(
  protein: number,
  carbs: number,
  fat: number,
): number {
  return Math.round(4 * protein + 4 * carbs + 9 * fat);
}

/**
 * Validates per-item calories and macros against physical hard ceilings
 * and Atwater 4-4-9 consistency.
 */
export function validateFoodMacros(input: {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}): FoodMacroValidationResult {
  const { calories, protein, carbs, fat } = input;
  const fields = [calories, protein, carbs, fat];

  if (fields.some((v) => !Number.isFinite(v) || v < 0)) {
    return {
      ok: false,
      error: "Enter valid non-negative numbers.",
      expectedCalories: 0,
      variancePct: 0,
    };
  }

  const expectedCalories = expectedAtwaterCalories(protein, carbs, fat);

  if (calories > MAX_ITEM_KCAL) {
    return {
      ok: false,
      error: `Calories look too high for one item (max ${MAX_ITEM_KCAL.toLocaleString()} kcal). Check for extra digits.`,
      expectedCalories,
      variancePct: 0,
    };
  }

  if (protein > MAX_ITEM_PROTEIN_G) {
    return {
      ok: false,
      error: `Protein looks too high for one item (max ${MAX_ITEM_PROTEIN_G}g). Check for extra digits or units.`,
      expectedCalories,
      variancePct: 0,
    };
  }

  if (carbs > MAX_ITEM_CARBS_G) {
    return {
      ok: false,
      error: `Carbs look too high for one item (max ${MAX_ITEM_CARBS_G}g). Check for extra digits or units.`,
      expectedCalories,
      variancePct: 0,
    };
  }

  if (fat > MAX_ITEM_FAT_G) {
    return {
      ok: false,
      error: `Fat looks too high for one item (max ${MAX_ITEM_FAT_G}g). Check for extra digits or units.`,
      expectedCalories,
      variancePct: 0,
    };
  }

  const variancePct =
    expectedCalories > 0
      ? (Math.abs(calories - expectedCalories) / expectedCalories) * 100
      : calories > 60
        ? 100
        : 0;

  let warning: string | undefined;

  if (
    calories > WARN_ITEM_KCAL ||
    protein > WARN_ITEM_PROTEIN_G ||
    fat > WARN_ITEM_FAT_G
  ) {
    warning = `Double-check portion — ${Math.round(calories).toLocaleString()} kcal is very high for one serving.`;
  } else if (
    expectedCalories >= 60 &&
    calories >= 60 &&
    Math.abs(calories - expectedCalories) > Math.max(60, 0.35 * expectedCalories)
  ) {
    warning = `Macros imply ~${expectedCalories.toLocaleString()} kcal (4·P + 4·C + 9·F), vs ${Math.round(calories).toLocaleString()} entered.`;
  }

  return {
    ok: true,
    ...(warning ? { warning } : {}),
    expectedCalories,
    variancePct: Math.round(variancePct),
  };
}
