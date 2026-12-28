import type {
  ExperimentTargetKey,
  ExperimentVerdict,
  MeasureKey,
} from "@/types/experiments";

/**
 * PLACEHOLDER (D6) — owner to confirm.
 * Minimum protein target allowed in experiments, in grams per kg body weight.
 */
export const PROTEIN_MIN_G_PER_KG = 0.8;

/** D8: minimum experiment length (days) by watched measure category. */
export const MEASURE_MIN_DAYS: Record<MeasureKey, { days: number; reason: string }> = {
  sessionVolume: { days: 21, reason: "Training measures need at least 21 days to show a stable shift." },
  strength1rm: { days: 21, reason: "Training measures need at least 21 days to show a stable shift." },
  waist: { days: 28, reason: "Body measures move slowly and need at least 28 days." },
  weight: { days: 28, reason: "Body measures move slowly and need at least 28 days." },
  proteinIntake: { days: 14, reason: "Nutrition measures need at least 14 days." },
  waterIntake: { days: 14, reason: "Nutrition measures need at least 14 days." },
  steps: { days: 14, reason: "Daily activity measures need at least 14 days." },
  sleepDuration: { days: 14, reason: "Sleep measures need at least 14 days." },
  mood: { days: 14, reason: "Mood measures need at least 14 days." },
  energy: { days: 14, reason: "Energy measures need at least 14 days." },
};

/** D5: calories are never experimentable in v1. */
export const EXPERIMENTABLE_TARGETS: readonly ExperimentTargetKey[] = [
  "protein",
  "steps",
  "water",
  "sleep",
  "trainingDays",
  "supplement",
];

export const DEFAULT_WATCH_FOR_TARGET: Record<ExperimentTargetKey, MeasureKey[]> = {
  protein: ["sessionVolume", "waist"],
  steps: ["waist", "energy"],
  water: ["sessionVolume", "energy"],
  sleep: ["mood", "sessionVolume"],
  trainingDays: ["sessionVolume", "energy"],
  supplement: ["sessionVolume", "mood"],
};

export const MEASURE_LABELS: Record<MeasureKey, string> = {
  sessionVolume: "Session volume",
  strength1rm: "Estimated 1RM",
  waist: "Waist",
  weight: "Weight",
  sleepDuration: "Sleep duration",
  mood: "Mood",
  energy: "Energy",
  proteinIntake: "Daily protein",
  steps: "Daily steps",
  waterIntake: "Daily water",
};

/** Helpful direction per measure (+1 higher is better, -1 lower is better). */
export function helpfulDirectionForMeasure(
  measure: MeasureKey,
  northStarDirection: "up" | "down" | "maintain" = "down",
): 1 | -1 {
  if (measure === "waist" || measure === "weight") {
    return northStarDirection === "up" ? 1 : -1;
  }
  return 1;
}

export function minimumDaysForWatch(watch: readonly MeasureKey[]): { days: number; reason: string } {
  if (watch.length === 0) return { days: 14, reason: "Needs at least 14 days." };
  let best = MEASURE_MIN_DAYS[watch[0]!];
  for (const m of watch) {
    if (MEASURE_MIN_DAYS[m].days > best.days) best = MEASURE_MIN_DAYS[m];
  }
  return best;
}

/** D6 safety floor validation for experiment trial values. */
export function validateExperimentValue(input: {
  targetKey: string;
  value: number;
  bodyWeightKg?: number;
}): { ok: boolean; error?: string } {
  if (input.targetKey === "calories") {
    return { ok: false, error: "Calories cannot be experimented on yet." };
  }
  if (!Number.isFinite(input.value) || input.value <= 0) {
    return { ok: false, error: "Enter a value above zero." };
  }
  if (input.targetKey === "protein") {
    const bw = input.bodyWeightKg && input.bodyWeightKg > 0 ? input.bodyWeightKg : 65;
    const minG = Math.round(bw * PROTEIN_MIN_G_PER_KG);
    if (input.value < minG) {
      return {
        ok: false,
        error: `Protein cannot go below ${minG} g (${PROTEIN_MIN_G_PER_KG} g/kg safety floor).`,
      };
    }
  }
  return { ok: true };
}

export type MeasureSample = {
  measure: MeasureKey;
  beforeAvg: number | null;
  beforeN: number;
  duringAvg: number | null;
  duringN: number;
};

export type VerdictResult = {
  verdict: ExperimentVerdict;
  label: string;
  summary: string;
  pctChange: number | null;
  primaryMeasure: MeasureKey | null;
  beforeN: number;
  duringN: number;
};

/**
 * Pure verdict engine (Section 8.3).
 * Uses ONLY the watched measures. Never uses red or "failed".
 * Always ends summary with "A comparison, not a cause."
 */
export function evaluateExperimentVerdict(input: {
  watch: readonly MeasureKey[];
  samples: readonly MeasureSample[];
  plannedDays: number;
  endedEarly?: boolean;
  northStarDirection?: "up" | "down" | "maintain";
}): VerdictResult {
  const minRequired = minimumDaysForWatch(input.watch).days;
  const watchedSamples = input.samples.filter((s) => input.watch.includes(s.measure));

  const primary = watchedSamples[0] ?? null;
  const beforeN = primary?.beforeN ?? 0;
  const duringN = primary?.duringN ?? 0;

  if (!primary || input.plannedDays < minRequired || beforeN < 5 || duringN < 5) {
    return {
      verdict: "too-early",
      label: "Too early",
      summary: `Too early to call (n = ${beforeN} before, n = ${duringN} during). A comparison, not a cause.`,
      pctChange: null,
      primaryMeasure: primary?.measure ?? null,
      beforeN,
      duringN,
    };
  }

  if (input.endedEarly) {
    return {
      verdict: "no-clear-change",
      label: "No clear change",
      summary: `Ended early (n = ${beforeN} before, n = ${duringN} during). A comparison, not a cause.`,
      pctChange: null,
      primaryMeasure: primary.measure,
      beforeN,
      duringN,
    };
  }

  const beforeAvg = primary.beforeAvg ?? 0;
  const duringAvg = primary.duringAvg ?? 0;
  if (beforeAvg <= 0) {
    return {
      verdict: "too-early",
      label: "Too early",
      summary: `Not enough baseline data (n = ${beforeN} before, n = ${duringN} during). A comparison, not a cause.`,
      pctChange: null,
      primaryMeasure: primary.measure,
      beforeN,
      duringN,
    };
  }

  const rawPct = ((duringAvg - beforeAvg) / beforeAvg) * 100;
  const dir = helpfulDirectionForMeasure(primary.measure, input.northStarDirection);
  const signedHelpfulPct = rawPct * dir;
  const absPct = Math.abs(rawPct);

  let verdict: ExperimentVerdict;
  let label: string;
  if (signedHelpfulPct >= 20) {
    verdict = "supported";
    label = "Supported";
  } else if (signedHelpfulPct >= 10) {
    verdict = "supported-little";
    label = "Supported, a little";
  } else if (signedHelpfulPct <= -10) {
    verdict = "not-supported";
    label = "Not supported";
  } else {
    verdict = "no-clear-change";
    label = "No clear change";
  }

  const dirWord = rawPct >= 0 ? "higher" : "lower";
  const measureLabel = MEASURE_LABELS[primary.measure];
  return {
    verdict,
    label,
    summary: `${measureLabel} ran ${absPct.toFixed(0)}% ${dirWord} (n = ${beforeN} before, n = ${duringN} during). A comparison, not a cause.`,
    pctChange: Number(rawPct.toFixed(1)),
    primaryMeasure: primary.measure,
    beforeN,
    duringN,
  };
}
