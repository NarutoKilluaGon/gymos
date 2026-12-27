import type { WorkoutExercise, WorkoutSession, WorkoutSet } from "@/types/gymos";

export type WeightUnit = "kg" | "lb";

const KG_PER_LB = 0.45359237;

export const DEFAULT_BODYWEIGHT_KG = 70;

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

/** Completion is based on work performed, not prefilled exercises. */
export function sessionSetProgress(session: WorkoutSession): { value: number; target: number } {
  const sets = session.exercises.flatMap((exercise) => exercise.sets).filter((set) => !set.warmup);
  return { value: sets.filter((set) => set.completed).length, target: sets.length };
}

/** The set's weight in kg (extra load for bodyweight exercises). */
export const setWeightKg = (set: WorkoutSet): number =>
  toKg(set.weight ?? 0, set.unit ?? "kg");

const FLOOR_CORE_PATTERNS = [
  "crunch",
  "sit-up",
  "situp",
  "sit up",
  "plank",
  "leg raise",
  "knee raise",
  "flutter kick",
  "russian twist",
  "ab wheel",
  "dead bug",
  "bird dog",
  "bicycle",
  "v-up",
  "hollow hold",
  "mountain climber",
];

const PARTIAL_BW_PATTERNS = [
  "push-up",
  "pushup",
  "push up",
  "inverted row",
  "pike push",
];

/**
 * Approximate fraction of body weight actually moved during a bodyweight
 * exercise. Prevents floor-core lifts like Crunch from inflating volume with
 * 100% of body weight (e.g. 61 kg × 10 reps = 610 kg).
 */
export function bodyweightFactorForExercise(name?: string): number {
  if (!name) return 1;
  const lower = name.toLowerCase();
  if (FLOOR_CORE_PATTERNS.some((p) => lower.includes(p))) return 0;
  if (PARTIAL_BW_PATTERNS.some((p) => lower.includes(p))) return 0.65;
  return 1;
}

/** Total load moved, kg. Bodyweight exercises add scaled body weight (never below
 *  zero, so a heavily assisted set can't go negative). */
export function loadKg(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: Pick<WorkoutExercise, "bodyweight"> & { name?: string },
  set: WorkoutSet,
): number {
  const extra = setWeightKg(set);

  if (!exercise.bodyweight) return extra;
  const factor = bodyweightFactorForExercise(exercise.name);
  const bw = (session.bodyweightKg || DEFAULT_BODYWEIGHT_KG) * factor;
  return Math.max(0, bw + extra);
}

/** Epley estimated-1RM style score; reps alone when there is no load. */
export function score(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: Pick<WorkoutExercise, "bodyweight">,
  set: WorkoutSet,
): number {
  const load = loadKg(session, exercise, set);

  return load ? load * (1 + set.reps / 30) : set.reps;
}

export function bestSet(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: WorkoutExercise,
): WorkoutSet | undefined {
  return [...workSets(exercise)].sort(
    (a, b) => score(session, exercise, b) - score(session, exercise, a),
  )[0];
}

/** Volume (kg × reps over work sets) for a whole session. */
export function sessionVolumeKg(session: WorkoutSession): number {
  return session.exercises.reduce(
    (sum, exercise) =>
      sum +
      workSets(exercise).reduce(
        (inner, set) => inner + loadKg(session, exercise, set) * set.reps,
        0,
      ),
    0,
  );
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
