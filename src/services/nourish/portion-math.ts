import { parseLeadingQuantity } from "@/services/meal-description-parsing";
import { normalizeUnit } from "@/services/food-db";
import {
  NUTRIENT_KEYS,
  type Micronutrients,
  type NutritionBasis,
} from "@/types/gymos";

const MASS_TO_G: Record<string, number> = {
  g: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  kilogram: 1000,
  oz: 28.349523125,
  lb: 453.59237,
};

const VOLUME_TO_ML: Record<string, number> = {
  ml: 1,
  milliliter: 1,
  milliliters: 1,
  l: 1000,
  liter: 1000,
  liters: 1000,
};

export type NutrientValues = {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
} & Micronutrients;

export type PortionScaleResult =
  | {
      ok: true;
      factor: number;
      displayQty: string;
    }
  | {
      ok: false;
      reason: "invalid_amount" | "needs_conversion" | "incompatible_unit";
      message: string;
    };

function roundPrecision(value: number): number {
  // Keep 4 decimal places internally; callers round only for display.
  return Math.round(value * 10000) / 10000;
}

function canonicalUnit(raw?: string): string {
  if (!raw) return "";
  const lower = raw.trim().toLowerCase();
  if (lower in MASS_TO_G || lower in VOLUME_TO_ML) return lower;
  return normalizeUnit(lower);
}

/** Remember one named household portion without replacing other portion sizes. */
export function withNamedPortion(
  basis: NutritionBasis,
  unit: string,
  measure: number,
): NutritionBasis {
  const canonical = canonicalUnit(unit) || "serving";
  const isMass = basis.kind === "per_100g";
  const portion = isMass ? { unit: canonical, massG: measure } : { unit: canonical, volumeMl: measure };
  return {
    ...basis,
    ...(canonical === "serving"
      ? isMass ? { servingMassG: measure } : { servingVolumeMl: measure }
      : {}),
    namedPortions: [
      ...(basis.namedPortions ?? []).filter((p) => canonicalUnit(p.unit) !== canonical),
      ...(canonical === "serving" ? [] : [portion]),
    ],
  };
}

/**
 * Validate a user-entered portion quantity. Rejects negative, zero, NaN,
 * Infinity, or non-numeric values with an editable error message.
 */
export function validatePortionAmount(
  amount: number,
  options?: { allowZero?: boolean },
): { ok: true; amount: number } | { ok: false; message: string } {
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    return { ok: false, message: "Enter a valid finite quantity." };
  }
  if (amount < 0) {
    return { ok: false, message: "Quantity cannot be negative." };
  }
  if (!options?.allowZero && amount === 0) {
    return { ok: false, message: "Quantity must be greater than zero." };
  }
  return { ok: true, amount };
}

/**
 * Scale EVERY known macro and micronutrient by `factor` together.
 * - Preserves genuine known `0` values (`0 * factor === 0`).
 * - Leaves missing/undefined nutrients as `undefined` (unknown never becomes zero).
 * - Avoids premature integer rounding so recipe sums stay accurate.
 */
export function scaleAllNutrients<T extends NutrientValues>(
  item: T,
  factor: number,
): T {
  const out: T = { ...item };
  const record = out as Record<string, unknown>;

  for (const key of NUTRIENT_KEYS) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      record[key] = roundPrecision(value * factor);
    }
  }

  return out;
}

/**
 * Derive a structured mass/volume basis from a saved food's optional `basis`
 * or legacy `qty` string (without guessing household bowls/pieces).
 */
export function resolveBasisInfo(input: {
  basis?: NutritionBasis;
  savedQty?: string;
}): {
  baseAmount: number;
  baseUnit: string;
  servingMassG?: number;
  servingVolumeMl?: number;
} {
  const { basis, savedQty } = input;

  if (basis?.kind === "per_100g") {
    return {
      baseAmount: 100,
      baseUnit: "g",
      servingMassG: basis.servingMassG ?? 100,
    };
  }
  if (basis?.kind === "per_100ml") {
    return {
      baseAmount: 100,
      baseUnit: "ml",
      servingVolumeMl: basis.servingVolumeMl ?? 100,
    };
  }
  if (basis?.kind === "per_serving") {
    return {
      baseAmount: 1,
      baseUnit: "serving",
      servingMassG: basis.servingMassG,
      servingVolumeMl: basis.servingVolumeMl,
    };
  }

  if (savedQty) {
    const parsed = parseLeadingQuantity(savedQty);
    const amt =
      parsed.amount !== undefined && Number.isFinite(parsed.amount) && parsed.amount > 0
        ? parsed.amount
        : 1;
    const unit = canonicalUnit(parsed.unit);
    if (unit in MASS_TO_G) {
      return {
        baseAmount: amt,
        baseUnit: unit,
        servingMassG: amt * MASS_TO_G[unit]!,
      };
    }
    if (unit in VOLUME_TO_ML) {
      return {
        baseAmount: amt,
        baseUnit: unit,
        servingVolumeMl: amt * VOLUME_TO_ML[unit]!,
      };
    }
    return {
      baseAmount: amt,
      baseUnit: unit || "serving",
    };
  }

  return { baseAmount: 1, baseUnit: "serving" };
}

/**
 * Resolve the exact scaling factor from a food's nutrition basis to an eaten
 * portion. Never guesses unknown household weights (e.g. "150 g" of a "1 bowl"
 * with unknown weight) and never treats grams and millilitres as interchangeable.
 */
export function resolvePortionScale(input: {
  basis?: NutritionBasis;
  savedQty?: string;
  eatenAmount: number;
  eatenUnit?: string;
}): PortionScaleResult {
  const valid = validatePortionAmount(input.eatenAmount);
  if (!valid.ok) {
    return { ok: false, reason: "invalid_amount", message: valid.message };
  }

  const base = resolveBasisInfo(input);
  const eatenAmt = valid.amount;
  const eatenUnit = canonicalUnit(input.eatenUnit);
  const baseUnit = canonicalUnit(base.baseUnit);

  const fmtAmt = Number.isInteger(eatenAmt)
    ? String(eatenAmt)
    : String(Math.round(eatenAmt * 100) / 100);
  const displayQty = eatenUnit
    ? `${fmtAmt} ${eatenUnit}`
    : `${fmtAmt} ${eatenAmt === 1 ? "serving" : "servings"}`;

  const isBaseMetric = baseUnit in MASS_TO_G || baseUnit in VOLUME_TO_ML;

  // 1. No unit specified on eaten amount -> multiplier ONLY when base is a
  //    serving/countable unit (never divide a serving count by 100 g / 100 ml).
  if (!eatenUnit) {
    if (isBaseMetric) {
      return {
        ok: false,
        reason: "needs_conversion",
        message: `Enter the amount in ${baseUnit} (serving size for this food is unknown).`,
      };
    }
    return { ok: true, factor: eatenAmt / base.baseAmount, displayQty };
  }

  // 2. Mass -> Mass (or Mass -> Serving when servingMassG is known)
  if (eatenUnit in MASS_TO_G) {
    const eatenG = eatenAmt * MASS_TO_G[eatenUnit]!;
    if (baseUnit in MASS_TO_G) {
      const baseG = base.baseAmount * MASS_TO_G[baseUnit]!;
      return { ok: true, factor: eatenG / baseG, displayQty };
    }
    if (typeof base.servingMassG === "number" && base.servingMassG > 0) {
      return { ok: true, factor: eatenG / base.servingMassG, displayQty };
    }
    if (baseUnit in VOLUME_TO_ML) {
      return {
        ok: false,
        reason: "incompatible_unit",
        message: "Cannot convert grams to millilitres without a supported conversion.",
      };
    }
    return {
      ok: false,
      reason: "needs_conversion",
      message: `Weight for 1 ${baseUnit || "serving"} is unknown. Enter its grams or log a serving multiplier.`,
    };
  }

  // 3. Volume -> Volume (or Volume -> Serving when servingVolumeMl is known)
  if (eatenUnit in VOLUME_TO_ML) {
    const eatenMl = eatenAmt * VOLUME_TO_ML[eatenUnit]!;
    if (baseUnit in VOLUME_TO_ML) {
      const baseMl = base.baseAmount * VOLUME_TO_ML[baseUnit]!;
      return { ok: true, factor: eatenMl / baseMl, displayQty };
    }
    if (typeof base.servingVolumeMl === "number" && base.servingVolumeMl > 0) {
      return { ok: true, factor: eatenMl / base.servingVolumeMl, displayQty };
    }
    if (baseUnit in MASS_TO_G) {
      return {
        ok: false,
        reason: "incompatible_unit",
        message: "Cannot convert millilitres to grams without a supported conversion.",
      };
    }
    return {
      ok: false,
      reason: "needs_conversion",
      message: `Volume for 1 ${baseUnit || "serving"} is unknown. Enter its ml or log a serving multiplier.`,
    };
  }

  // Household measures are food- and unit-specific: a bowl is not a serving.
  const named = input.basis?.namedPortions?.find(
    (portion) => canonicalUnit(portion.unit) === eatenUnit,
  );
  const measure = baseUnit in MASS_TO_G ? named?.massG : named?.volumeMl;
  if (isBaseMetric && typeof measure === "number" && Number.isFinite(measure) && measure > 0) {
    const baseMeasure = base.baseAmount * (MASS_TO_G[baseUnit] ?? VOLUME_TO_ML[baseUnit]!);
    return { ok: true, factor: eatenAmt * measure / baseMeasure, displayQty };
  }

  // 4. Matching non-metric unit (e.g. roti -> roti, serving -> serving, bowl -> bowl).
  //    If the user asks for "serving(s)" on a per-100g/per-100ml food:
  //    - If an explicit personal servingMassG / servingVolumeMl was saved, USE IT.
  //    - Otherwise ask for clarification instead of dividing 1 / 100.
  if (eatenUnit === "serving" || eatenUnit === "servings") {
    if (isBaseMetric) {
      if (
        baseUnit in MASS_TO_G &&
        typeof input.basis?.servingMassG === "number" &&
        Number.isFinite(input.basis.servingMassG) &&
        input.basis.servingMassG > 0
      ) {
        const baseG = base.baseAmount * MASS_TO_G[baseUnit]!;
        return {
          ok: true,
          factor: (eatenAmt * input.basis.servingMassG) / baseG,
          displayQty,
        };
      }
      if (
        baseUnit in VOLUME_TO_ML &&
        typeof input.basis?.servingVolumeMl === "number" &&
        Number.isFinite(input.basis.servingVolumeMl) &&
        input.basis.servingVolumeMl > 0
      ) {
        const baseMl = base.baseAmount * VOLUME_TO_ML[baseUnit]!;
        return {
          ok: true,
          factor: (eatenAmt * input.basis.servingVolumeMl) / baseMl,
          displayQty,
        };
      }
      return {
        ok: false,
        reason: "needs_conversion",
        message: `Serving size for this food is unknown (${base.baseAmount} ${baseUnit} basis). Enter the amount in ${baseUnit}.`,
      };
    }
    return { ok: true, factor: eatenAmt / base.baseAmount, displayQty };
  }

  if (eatenUnit === baseUnit && !isBaseMetric) {
    return { ok: true, factor: eatenAmt / base.baseAmount, displayQty };
  }

  // 5. Unknown conversion between different household units
  return {
    ok: false,
    reason: "needs_conversion",
    message: `Cannot convert "${eatenUnit}" to "${baseUnit || "serving"}" without a known basis.`,
  };
}

/**
 * Compute nutrients for a portion of a homemade recipe batch.
 * - If `eatenGrams` and `cookedWeightG` are provided: fraction = eatenGrams / cookedWeightG.
 * - Otherwise uses `servingsEaten / totalServings`.
 * Scales all known nutrients together without turning missing nutrients into 0.
 */
export function scaleRecipeBatch<T extends NutrientValues>(input: {
  batchTotals: T;
  totalServings: number;
  cookedWeightG?: number;
  eatenServings?: number;
  eatenGrams?: number;
}): PortionScaleResult & { nutrients?: T } {
  if (input.eatenGrams !== undefined) {
    const validG = validatePortionAmount(input.eatenGrams);
    if (!validG.ok) {
      return { ok: false, reason: "invalid_amount", message: validG.message };
    }
    if (
      typeof input.cookedWeightG !== "number" ||
      !Number.isFinite(input.cookedWeightG) ||
      input.cookedWeightG <= 0
    ) {
      return {
        ok: false,
        reason: "needs_conversion",
        message: "Add the recipe's cooked batch weight (g) to log by grams.",
      };
    }
    const factor = validG.amount / input.cookedWeightG;
    return {
      ok: true,
      factor,
      displayQty: `${Math.round(validG.amount * 100) / 100} g`,
      nutrients: scaleAllNutrients(input.batchTotals, factor),
    };
  }

  const eatenServ = input.eatenServings ?? 1;
  const validS = validatePortionAmount(eatenServ);
  if (!validS.ok) {
    return { ok: false, reason: "invalid_amount", message: validS.message };
  }
  const totalS =
    Number.isFinite(input.totalServings) && input.totalServings > 0
      ? input.totalServings
      : 1;
  const factor = validS.amount / totalS;
  return {
    ok: true,
    factor,
    displayQty: `${validS.amount} ${validS.amount === 1 ? "serving" : "servings"}`,
    nutrients: scaleAllNutrients(input.batchTotals, factor),
  };
}
