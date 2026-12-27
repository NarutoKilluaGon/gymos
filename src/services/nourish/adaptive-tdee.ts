/**
 * On-device Adaptive TDEE & Baseline-Steps Delta engine (zero ML).
 *
 * Solves the Mifflin–St Jeor + Daily Steps double-counting trap:
 * - Days 1–13: Only steps ABOVE the user's declared daily baseline add bonus kcal.
 * - Day 14+: Real maintenance is calculated directly from logged intake and
 *   exponentially smoothed (EMA) scale weight change (energy balance physics).
 */

export type StepBaselineBand = "desk" | "normal" | "active" | "onFeet";

export const STEP_BASELINE_MIDPOINTS: Readonly<Record<StepBaselineBand, number>> = {
  desk: 3000, // < 4,000 steps/day
  normal: 5500, // 4,000–7,000 steps/day
  active: 8500, // 7,000–10,000 steps/day
  onFeet: 12000, // 10,000+ steps/day
};

export const STEP_LIFESTYLE_MULTIPLIERS: Readonly<Record<StepBaselineBand, number>> = {
  desk: 1.2,
  normal: 1.3,
  active: 1.42,
  onFeet: 1.55,
};

const KCAL_PER_KG_BODYMASS = 7700;
const KCAL_PER_STEP_PER_KG = 0.00042; // ~0.55 kcal/kg/km ÷ 1,300 steps/km
const DEFAULT_EMA_ALPHA = 0.12;
const MIN_LOGGED_DAYS = 10;
const MIN_WEIGH_INS = 6;
const MIN_SPAN_DAYS = 14;

/**
 * Bonus kcal strictly from steps ABOVE the declared baseline band.
 * Returns 0 when at or below baseline so Mifflin–St Jeor is never double-counted.
 */
export function extraStepBonusKcal(input: {
  steps: number;
  baselineBand: StepBaselineBand;
  weightKg: number;
}): number {
  const baseline = STEP_BASELINE_MIDPOINTS[input.baselineBand];
  const delta = Math.max(0, input.steps - baseline);
  if (delta <= 0) return 0;

  return Math.round(delta * input.weightKg * KCAL_PER_STEP_PER_KG);
}

export type WeightPoint = {
  key: string; // YYYY-MM-DD
  kg: number;
};

export type IntakePoint = {
  key: string; // YYYY-MM-DD
  kcal: number;
};

/** Exponentially smoothed moving average of sorted scale weights. */
export function computeEmaWeights(
  points: readonly WeightPoint[],
  alpha = DEFAULT_EMA_ALPHA,
): WeightPoint[] {
  const sorted = [...points]
    .filter((p) => Number.isFinite(p.kg) && p.kg > 0)
    .sort((a, b) => a.key.localeCompare(b.key));

  if (sorted.length === 0) return [];

  const result: WeightPoint[] = [];
  let ema = sorted[0]!.kg;

  for (const pt of sorted) {
    ema = alpha * pt.kg + (1 - alpha) * ema;
    result.push({ key: pt.key, kg: Math.round(ema * 100) / 100 });
  }

  return result;
}

export type AdaptiveTdeeResult =
  | {
      ready: false;
      loggedDays: number;
      weighIns: number;
      spanDays: number;
      reason: string;
    }
  | {
      ready: true;
      maintenanceKcal: number;
      avgIntakeKcal: number;
      deltaWeightKg: number;
      spanDays: number;
      confidence: number; // 0..1
      explanation: string;
    };

function daysBetweenKeys(fromKey: string, toKey: string): number {
  const a = new Date(`${fromKey}T00:00:00`).getTime();
  const b = new Date(`${toKey}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/**
 * Pure physics adaptive TDEE solver:
 *   TDEE = Average Daily Intake - (Delta EMA Weight in kg * 7700) / spanDays
 */
export function computeAdaptiveTdee(input: {
  intakes: readonly IntakePoint[];
  weights: readonly WeightPoint[];
  windowDays?: number;
}): AdaptiveTdeeResult {
  const validIntakes = input.intakes.filter(
    (d) => Number.isFinite(d.kcal) && d.kcal >= 800 && d.kcal <= 8000,
  );
  const ema = computeEmaWeights(input.weights);
  const spanDays =
    ema.length >= 2 ? daysBetweenKeys(ema[0]!.key, ema[ema.length - 1]!.key) : 0;

  if (
    validIntakes.length < MIN_LOGGED_DAYS ||
    ema.length < MIN_WEIGH_INS ||
    spanDays < MIN_SPAN_DAYS
  ) {
    return {
      ready: false,
      loggedDays: validIntakes.length,
      weighIns: ema.length,
      spanDays,
      reason: `Needs ${MIN_LOGGED_DAYS} logged food days (${validIntakes.length}/${MIN_LOGGED_DAYS}) and ${MIN_WEIGH_INS} weigh-ins (${ema.length}/${MIN_WEIGH_INS}) across ${MIN_SPAN_DAYS} days (${spanDays}/${MIN_SPAN_DAYS}).`,
    };
  }

  const avgIntakeKcal =
    validIntakes.reduce((sum, d) => sum + d.kcal, 0) / validIntakes.length;
  const deltaWeightKg = ema[ema.length - 1]!.kg - ema[0]!.kg;
  const dailyEnergyImbalance = (deltaWeightKg * KCAL_PER_KG_BODYMASS) / spanDays;
  const rawMaintenance = avgIntakeKcal - dailyEnergyImbalance;
  const maintenanceKcal = Math.max(
    1200,
    Math.min(6000, Math.round(rawMaintenance)),
  );
  const confidence = Math.min(
    1,
    Math.round(((validIntakes.length / 28) * 0.6 + (ema.length / 14) * 0.4) * 100) /
      100,
  );

  return {
    ready: true,
    maintenanceKcal,
    avgIntakeKcal: Math.round(avgIntakeKcal),
    deltaWeightKg: Math.round(deltaWeightKg * 100) / 100,
    spanDays,
    confidence,
    explanation: `From ${validIntakes.length} food days (avg ${Math.round(avgIntakeKcal)} kcal) and ${deltaWeightKg >= 0 ? "+" : ""}${(Math.round(deltaWeightKg * 100) / 100).toFixed(2)} kg trend over ${spanDays} days.`,
  };
}
