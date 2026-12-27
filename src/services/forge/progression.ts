import type { WorkoutExercise, WorkoutSession } from "@/types/gymos";
import type { WeightUnit } from "./load";
import { convert } from "./load";
import { topReps } from "./build";

export const PROGRESSION_STEP: Record<WeightUnit, number> = { kg: 2.5, lb: 5 };

export type ProgressionSuggestion = {
  suggestedWeight: number;
  unit: WeightUnit;
  text: string;
};

export function getProgressionSuggestion(input: {
  exercise: WorkoutExercise;
  sessions: readonly WorkoutSession[];
  unit: WeightUnit;
  enabled?: boolean;
}): ProgressionSuggestion | null {
  const { exercise, sessions, unit, enabled = true } = input;
  if (!enabled) return null;

  // Never suggest for bodyweight exercises with assistance without a clear rule; skip those.
  if (
    exercise.bodyweight ||
    exercise.loadType === "bodyweight" ||
    exercise.loadType === "assisted"
  ) {
    return null;
  }

  const target = topReps(exercise.repTarget);
  if (target <= 0) return null;

  // Find previous completed sessions containing this exercise
  const matchingSessions: WorkoutSession[] = [];
  for (const session of sessions) {
    if (!session.endedAt) continue;
    const match = session.exercises.find((ex) => ex.exerciseId === exercise.exerciseId);
    if (match && match.sets.some((s) => s.completed && !s.warmup)) {
      matchingSessions.push(session);
    }
  }

  // Sort descending by date/startedAt
  matchingSessions.sort(
    (a, b) =>
      new Date(b.date || b.startedAt).getTime() -
      new Date(a.date || a.startedAt).getTime(),
  );

  // Need at least 2 prior sessions
  if (matchingSessions.length < 2) return null;

  const lastTwo = matchingSessions.slice(0, 2);

  // Check if user hit the top of the rep range on ALL working sets in both sessions
  for (const s of lastTwo) {
    const ex = s.exercises.find((e) => e.exerciseId === exercise.exerciseId);
    if (!ex) return null;
    const workSets = ex.sets.filter((st) => st.completed && !st.warmup);
    if (workSets.length === 0) return null;
    const hitAll = workSets.every((st) => st.reps >= target);
    if (!hitAll) return null;
  }

  // Get the weight from the most recent session's top set
  const recentEx = lastTwo[0].exercises.find((e) => e.exerciseId === exercise.exerciseId)!;
  const recentWorkSets = recentEx.sets.filter((st) => st.completed && !st.warmup);
  const maxWeightKg = Math.max(
    ...recentWorkSets.map((st) => convert(st.weight || 0, st.unit || "kg", "kg")),
  );

  if (maxWeightKg <= 0) return null;

  const currentWeightInUnit = convert(maxWeightKg, "kg", unit);
  const step = PROGRESSION_STEP[unit];
  const suggestedWeight = Math.round((currentWeightInUnit + step) * 2) / 2;

  return {
    suggestedWeight,
    unit,
    text: `Try ${suggestedWeight} ${unit} today`,
  };
}
