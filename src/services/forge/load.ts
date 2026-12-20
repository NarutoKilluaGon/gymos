import { resolveMeasurementKind } from "@/services/data-contract";
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from "@/types/gymos";

export type WeightUnit = "kg" | "lb";

const KG_PER_LB = 0.45359237;

export const toKg = (value: number, unit: WeightUnit): number =>
  unit === "lb" ? value * KG_PER_LB : value;

export const fromKg = (kg: number, unit: WeightUnit): number =>
  unit === "lb" ? kg / KG_PER_LB : kg;

export const convert = (
  value: number,
  from: WeightUnit,
  to: WeightUnit,
): number => (from === to ? value : fromKg(toKg(value, from), to));

export const round1 = (value: number): number => Math.round(value * 10) / 10;

/** A completed, non-warm-up set: the only kind that counts. */
export const isWorkSet = (set: WorkoutSet): boolean =>
  set.completed && !set.warmup;

export const workSets = (exercise: WorkoutExercise): WorkoutSet[] =>
  exercise.sets.filter(isWorkSet);

/** True when an exercise tracks duration or distance rather than rep volume. */
export function isTimedExercise(
  exercise: Pick<WorkoutExercise, "measurementKind" | "loadType" | "bodyweight">,
): boolean {
  const kind = resolveMeasurementKind(exercise);
  return kind === "timed" || kind === "distance";
}

/** True when an exercise uses assistance (lower assistance = improvement). */
export function isAssistedExercise(
  exercise: Pick<WorkoutExercise, "measurementKind" | "loadType" | "bodyweight">,
): boolean {
  const kind = resolveMeasurementKind(exercise);
  return kind === "assisted_reps" || exercise.loadType === "assisted";
}

/** True when a set contributes to weighted-repetition volume totals. */
export function countsTowardVolume(
  exercise: Pick<WorkoutExercise, "measurementKind" | "loadType" | "bodyweight">,
): boolean {
  const kind = resolveMeasurementKind(exercise);
  if (kind === "timed" || kind === "distance" || kind === "assisted_reps") {
    return false;
  }
  return true;
}

/** Duration in seconds for a timed/distance set (reads legacy `reps` only when known timed). */
export function setDurationSec(
  exercise: Pick<WorkoutExercise, "measurementKind" | "loadType" | "bodyweight">,
  set: WorkoutSet,
): number | null {
  if (typeof set.durationSec === "number" && Number.isFinite(set.durationSec)) {
    return Math.max(0, set.durationSec);
  }
  if (resolveMeasurementKind(exercise) === "timed") {
    return typeof set.reps === "number" && Number.isFinite(set.reps)
      ? Math.max(0, set.reps)
      : null;
  }
  return null;
}

/** Completion is based on work performed, not prefilled exercises. */
export function sessionSetProgress(session: WorkoutSession): { value: number; target: number } {
  const sets = session.exercises.flatMap((exercise) => exercise.sets).filter((set) => !set.warmup);
  return { value: sets.filter((set) => set.completed).length, target: sets.length };
}

/** The set's weight in kg (extra load for bodyweight exercises). */
export const setWeightKg = (set: WorkoutSet): number =>
  toKg(set.weight ?? 0, set.unit ?? "kg");

/**
 * Total known load moved, kg. Returns `null` when bodyweight is unknown on a
 * bodyweight exercise, or when the exercise is timed/distance — never invents
 * a default 70 kg bodyweight.
 */
export function knownLoadKg(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: Pick<WorkoutExercise, "bodyweight" | "loadType" | "measurementKind">,
  set: WorkoutSet,
): number | null {
  if (isTimedExercise(exercise)) return null;
  const extra = setWeightKg(set);

  if (exercise.bodyweight) {
    if (
      typeof session.bodyweightKg !== "number" ||
      !Number.isFinite(session.bodyweightKg) ||
      session.bodyweightKg <= 0
    ) {
      return null;
    }
    return Math.max(0, session.bodyweightKg + extra);
  }

  return extra;
}

/** Total load moved, kg. Timed/distance sets return 0. Missing bodyweight
 *  never assumes 70 kg — returns added load only (0 if none). */
export function loadKg(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: Pick<WorkoutExercise, "bodyweight" | "loadType" | "measurementKind">,
  set: WorkoutSet,
): number {
  if (isTimedExercise(exercise)) return 0;
  const extra = setWeightKg(set);

  if (exercise.bodyweight) {
    if (
      typeof session.bodyweightKg === "number" &&
      Number.isFinite(session.bodyweightKg) &&
      session.bodyweightKg > 0
    ) {
      return Math.max(0, session.bodyweightKg + extra);
    }
    // Missing bodyweight stays unknown: never fabricate a 70 kg baseline.
    return Math.max(0, extra);
  }

  return extra;
}

/**
 * Eligible strength comparison score.
 * - Timed/distance: NOT eligible for Epley 1RM (returns 0; compare duration separately).
 * - Assisted: NOT eligible for Epley 1RM (compare lower assistance / reps separately).
 * - Bodyweight without recorded bodyweight: compare added load or reps only.
 * - Weighted reps: Epley estimated 1RM when load > 0 and reps > 0 (capped at 30 reps for eligibility? keep existing formula for <= 30 reps).
 */
export function score(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: Pick<WorkoutExercise, "bodyweight" | "loadType" | "measurementKind">,
  set: WorkoutSet,
): number {
  if (isTimedExercise(exercise) || isAssistedExercise(exercise)) {
    return 0;
  }
  const load = knownLoadKg(session, exercise, set);
  if (load === null) {
    const extra = setWeightKg(set);
    if (extra > 0 && set.reps > 0) return extra * (1 + set.reps / 30);
    return Math.max(0, set.reps);
  }

  return load > 0 ? load * (1 + set.reps / 30) : Math.max(0, set.reps);
}

/**
 * Comparable progress metric for any supported exercise type.
 * Returns null when the record cannot be compared safely (e.g. missing bodyweight).
 */
export function setPerformanceScore(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: Pick<WorkoutExercise, "bodyweight" | "loadType" | "measurementKind">,
  set: WorkoutSet,
): { kind: "estimated_1rm" | "duration_sec" | "assistance" | "reps" | "none"; value: number } {
  const kind = resolveMeasurementKind(exercise);
  if (kind === "timed") {
    const sec = setDurationSec(exercise, set);
    return sec !== null && sec > 0
      ? { kind: "duration_sec", value: sec }
      : { kind: "none", value: 0 };
  }
  if (kind === "assisted_reps") {
    const assistKg =
      typeof set.assistance === "number" && Number.isFinite(set.assistance)
        ? toKg(Math.abs(set.assistance), set.unit ?? "kg")
        : Math.abs(setWeightKg(set));
    // Lower assistance is better; break ties with higher reps.
    return { kind: "assistance", value: set.reps * 1000 - assistKg };
  }
  if (kind === "distance") {
    return { kind: "none", value: 0 };
  }
  if (exercise.bodyweight && typeof session.bodyweightKg !== "number") {
    const extra = setWeightKg(set);
    if (extra > 0) return { kind: "estimated_1rm", value: extra * (1 + set.reps / 30) };
    return { kind: "reps", value: Math.max(0, set.reps) };
  }
  const s = score(session, exercise, set);
  return s > 0
    ? { kind: loadKg(session, exercise, set) > 0 ? "estimated_1rm" : "reps", value: s }
    : { kind: "none", value: 0 };
}

export function bestSet(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: WorkoutExercise,
): WorkoutSet | undefined {
  if (isTimedExercise(exercise)) {
    return [...workSets(exercise)].sort(
      (a, b) => (setDurationSec(exercise, b) ?? 0) - (setDurationSec(exercise, a) ?? 0),
    )[0];
  }
  if (isAssistedExercise(exercise)) {
    return [...workSets(exercise)].sort(
      (a, b) =>
        setPerformanceScore(session, exercise, b).value -
        setPerformanceScore(session, exercise, a).value,
    )[0];
  }
  return [...workSets(exercise)].sort(
    (a, b) => score(session, exercise, b) - score(session, exercise, a),
  )[0];
}

/**
 * Volume breakdown that explicitly separates contributing weighted-rep exercises
 * from excluded incompatible exercises (timed, distance, assisted, unknown BW).
 */
export function sessionVolumeBreakdown(session: WorkoutSession): {
  volumeKg: number;
  includedExerciseIds: string[];
  excludedExerciseIds: string[];
} {
  let volumeKg = 0;
  const includedExerciseIds: string[] = [];
  const excludedExerciseIds: string[] = [];

  for (const exercise of session.exercises) {
    if (!countsTowardVolume(exercise)) {
      excludedExerciseIds.push(exercise.exerciseId);
      continue;
    }

    let exerciseContributed = false;
    let hadUnknownBw = false;

    for (const set of workSets(exercise)) {
      const known = knownLoadKg(session, exercise, set);
      if (known === null) {
        hadUnknownBw = true;
        continue;
      }
      volumeKg += known * set.reps;
      exerciseContributed = true;
    }

    if (exerciseContributed) {
      includedExerciseIds.push(exercise.exerciseId);
    } else if (hadUnknownBw) {
      excludedExerciseIds.push(exercise.exerciseId);
    }
  }

  return { volumeKg, includedExerciseIds, excludedExerciseIds };
}

/** Volume (kg × reps over work sets) for weighted-repetition exercises only.
 *  Excludes timed, distance, assisted, and unknown-bodyweight sets. */
export function sessionVolumeKg(session: WorkoutSession): number {
  return sessionVolumeBreakdown(session).volumeKg;
}

/** "60×8", "BW×12", "BW+10×5", "BW−20×6". Shown in `unit`. */
export function formatSet(
  exercise: Pick<WorkoutExercise, "bodyweight">,
  set: WorkoutSet,
  unit: WeightUnit,
): string {
  const shown = round1(convert(set.weight ?? 0, set.unit ?? "kg", unit));

  if (exercise.bodyweight) {
    const extra = shown ? `${shown > 0 ? "+" : "−"}${Math.abs(shown)}` : "";

    return `BW${extra}×${set.reps}`;
  }

  return `${shown || "BW"}×${set.reps}`;
}

export const formatSets = (
  exercise: WorkoutExercise,
  unit: WeightUnit,
  onlyWork = true,
): string =>
  (onlyWork ? workSets(exercise) : exercise.sets)
    .map((set) => formatSet(exercise, set, unit))
    .join("  ");
