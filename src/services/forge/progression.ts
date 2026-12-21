import {
  resolveEquipmentContext,
  resolveLoadConvention,
  resolveMeasurementKind,
} from "@/services/data-contract";
import type {
  EquipmentContext,
  LoadConvention,
  ProgressionRuleConfig,
} from "@/types/forge";
import type { WorkoutExercise, WorkoutSession } from "@/types/gymos";
import type { WeightUnit } from "./load";
import { convert, round1 } from "./load";
import { topReps } from "./build";

export const PROGRESSION_STEP: Record<WeightUnit, number> = { kg: 2.5, lb: 5 };

/**
 * Product recency window (days) for considering prior sessions as recent
 * evidence. This is a product policy, not a scientific threshold.
 */
export const PROGRESSION_RECENCY_DAYS = 28;

/** Default gym equipment steps in each equipment's native unit. */
export const DEFAULT_EQUIPMENT_STEPS: Partial<
  Record<
    EquipmentContext,
    { increment: number; unit: WeightUnit; loadConvention: LoadConvention }
  >
> = {
  barbell: { increment: 2.5, unit: "kg", loadConvention: "total_load" },
  dumbbell: { increment: 2.5, unit: "kg", loadConvention: "per_limb" },
  machine: { increment: 5, unit: "kg", loadConvention: "stack" },
  cable: { increment: 2.5, unit: "kg", loadConvention: "stack" },
};

export type ResolvedEquipmentStep = {
  increment: number;
  unit: WeightUnit;
  loadConvention: LoadConvention;
  availableWeights?: number[];
};

/**
 * Resolve the equipment increment & load convention in the equipment's native
 * unit. Changing display units must not turn a 2.5 kg step into a 5 lb step.
 */
export function resolveEquipmentStep(
  exercise: Pick<
    WorkoutExercise,
    "loadType" | "measurementKind" | "equipmentContext" | "loadConvention"
  >,
  config?: ProgressionRuleConfig,
  presets?: Partial<
    Record<EquipmentContext, { increment: number; unit: WeightUnit }>
  >,
): ResolvedEquipmentStep {
  const equipmentContext = resolveEquipmentContext(exercise);
  const defaultStep = DEFAULT_EQUIPMENT_STEPS[equipmentContext] ?? {
    increment: PROGRESSION_STEP.kg,
    unit: "kg" as WeightUnit,
    loadConvention: resolveLoadConvention(exercise),
  };

  const preset = presets?.[equipmentContext];
  const unit: WeightUnit = config?.unit ?? preset?.unit ?? defaultStep.unit;
  const increment =
    config?.increment ?? preset?.increment ?? defaultStep.increment;
  const loadConvention =
    config?.loadConvention ??
    exercise.loadConvention ??
    defaultStep.loadConvention;

  return {
    increment,
    unit,
    loadConvention,
    ...(config?.availableWeights && config.availableWeights.length > 0
      ? { availableWeights: [...config.availableWeights].sort((a, b) => a - b) }
      : {}),
  };
}

export type ProgressionSuggestion = {
  suggestedWeight: number;
  unit: WeightUnit;
  nativeWeight: number;
  nativeUnit: WeightUnit;
  loadConvention: LoadConvention;
  text: string;
  explanation: string;
  qualifyingSessionDates: string[];
};

function nextAvailableWeight(
  currentNative: number,
  step: ResolvedEquipmentStep,
): number | null {
  if (step.availableWeights && step.availableWeights.length > 0) {
    const next = step.availableWeights.find((w) => w > currentNative + 1e-6);
    return next ?? null;
  }
  return round1(currentNative + step.increment);
}

function compatibleWorkingLoad(
  workSets: readonly { weight?: number; unit?: WeightUnit }[],
  nativeUnit: WeightUnit,
): number {
  const loads = workSets
    .map((st) => convert(st.weight ?? 0, st.unit ?? "kg", nativeUnit))
    .filter((w) => Number.isFinite(w) && w > 0)
    .sort((a, b) => a - b);

  if (loads.length === 0) return 0;
  // R07: Suppress a single-load recommendation when working sets use mixed loads
  // (e.g. top set 50 kg + back-off 30 kg) so we never flatten a top set to 32.5 kg.
  const min = loads[0]!;
  const max = loads[loads.length - 1]!;
  if (max - min > 0.01) return 0;
  return min;
}

function formatLoadConventionLabel(convention: LoadConvention): string {
  switch (convention) {
    case "per_limb":
      return "each";
    case "stack":
      return "on stack";
    case "total_load":
      return "total";
    default:
      return "";
  }
}

export function getProgressionSuggestion(input: {
  exercise: WorkoutExercise;
  sessions: readonly WorkoutSession[];
  unit: WeightUnit;
  enabled?: boolean;
  plannedSets?: number;
  now?: Date;
  recencyDays?: number;
  progressionConfig?: ProgressionRuleConfig;
  equipmentPresets?: Partial<
    Record<EquipmentContext, { increment: number; unit: WeightUnit }>
  >;
}): ProgressionSuggestion | null {
  const {
    exercise,
    sessions,
    unit,
    enabled = true,
    plannedSets,
    now = new Date(),
    recencyDays = PROGRESSION_RECENCY_DAYS,
    progressionConfig,
    equipmentPresets,
  } = input;

  if (!enabled) return null;

  const kind = resolveMeasurementKind(exercise);
  // Only weighted-repetition exercises use load-step progression suggestions.
  if (kind !== "weighted_reps") {
    return null;
  }

  const target = topReps(exercise.repTarget);
  if (target <= 0) return null;

  const requiredSets = Math.max(
    1,
    plannedSets ?? exercise.sets.filter((s) => !s.warmup).length,
  );
  const cutoffMs = now.getTime() - recencyDays * 86_400_000;

  // Find recent, comparable, non-deload completed sessions.
  const matchingSessions: WorkoutSession[] = [];
  for (const session of sessions) {
    if (!session.endedAt) continue;
    if (session.deload) continue;

    const sessionTime = new Date(
      session.date ? `${session.date}T12:00:00` : session.startedAt,
    ).getTime();
    if (!Number.isFinite(sessionTime) || sessionTime < cutoffMs) continue;

    const match = session.exercises.find(
      (ex) => ex.exerciseId === exercise.exerciseId,
    );
    if (!match) continue;

    // Exclude incompatible or ambiguous historical records.
    if (resolveMeasurementKind(match) !== kind) continue;

    const completedWork = match.sets.filter((s) => s.completed && !s.warmup);
    if (completedWork.length === 0) continue;

    matchingSessions.push(session);
  }

  // Sort descending by date/startedAt
  matchingSessions.sort(
    (a, b) =>
      new Date(b.date || b.startedAt).getTime() -
      new Date(a.date || a.startedAt).getTime(),
  );

  // Initial product rule: require at least 2 recent, comparable sessions.
  if (matchingSessions.length < 2) return null;

  const lastTwo = matchingSessions.slice(0, 2);

  for (const s of lastTwo) {
    const ex = s.exercises.find((e) => e.exerciseId === exercise.exerciseId);
    if (!ex) return null;
    const workSets = ex.sets.filter((st) => st.completed && !st.warmup);
    // Incomplete sessions (e.g. 1 of 3 planned sets) do NOT qualify.
    if (workSets.length < requiredSets) return null;
    const hitAll = workSets.every(
      (st) => (st.weight ?? 0) > 0 && st.reps >= target,
    );
    if (!hitAll) return null;
  }

  const step = resolveEquipmentStep(exercise, progressionConfig, equipmentPresets);
  const recentEx = lastTwo[0].exercises.find(
    (e) => e.exerciseId === exercise.exerciseId,
  )!;
  const recentWorkSets = recentEx.sets.filter((st) => st.completed && !st.warmup);
  const currentNative = compatibleWorkingLoad(recentWorkSets, step.unit);

  if (currentNative <= 0) return null;

  const nextNative = nextAvailableWeight(currentNative, step);
  if (nextNative === null) return null;

  const suggestedDisplay =
    unit === step.unit ? nextNative : round1(convert(nextNative, step.unit, unit));
  const convLabel = formatLoadConventionLabel(step.loadConvention);
  const suffix = convLabel ? ` ${convLabel}` : "";
  const dates = lastTwo.map((s) => s.date ?? s.startedAt.slice(0, 10));

  return {
    suggestedWeight: suggestedDisplay,
    unit,
    nativeWeight: nextNative,
    nativeUnit: step.unit,
    loadConvention: step.loadConvention,
    text: `Try ${suggestedDisplay} ${unit}${suffix} today`,
    explanation: `Hit ${target}+ reps on all ${requiredSets} working sets in 2 recent sessions (${dates.join(", ")}). Step: +${step.increment} ${step.unit}${suffix}.`,
    qualifyingSessionDates: dates,
  };
}
