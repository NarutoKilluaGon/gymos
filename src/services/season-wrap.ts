import type { ProgressPhoto, WorkoutSession } from "@/types/gymos";

export type SeasonWrapSummary = {
  periodLabel: string;
  workoutCount: number;
  prCount: number;
  photoCount: number;
  firstPhoto: ProgressPhoto | null;
  latestPhoto: ProgressPhoto | null;
  uniqueExercises: number;
  /** Most frequently logged exercise name. */
  signatureExercise: string | null;
};

/**
 * Pure local "Season / Year Wrap" builder from workouts + progress photos.
 * Zero cloud uploads — stays completely private on device.
 */
export function buildSeasonWrap(input: {
  sessions: readonly WorkoutSession[];
  photos: readonly ProgressPhoto[];
  fromDate: string;
  toDate: string;
  periodLabel: string;
}): SeasonWrapSummary {
  const completed = input.sessions.filter(
    (s) => Boolean(s.endedAt) && s.date && s.date >= input.fromDate && s.date <= input.toDate,
  );
  const periodPhotos = [...input.photos]
    .filter((p) => p.date >= input.fromDate && p.date <= input.toDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  const exerciseCounts = new Map<string, number>();
  let prCount = 0;

  for (const s of completed) {
    prCount += s.prs?.length ?? 0;
    for (const ex of s.exercises) {
      exerciseCounts.set(ex.name, (exerciseCounts.get(ex.name) ?? 0) + 1);
    }
  }

  let signatureExercise: string | null = null;
  let bestCount = 0;
  for (const [name, count] of exerciseCounts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      signatureExercise = name;
    }
  }

  return {
    periodLabel: input.periodLabel,
    workoutCount: completed.length,
    prCount,
    photoCount: periodPhotos.length,
    firstPhoto: periodPhotos[0] ?? null,
    latestPhoto: periodPhotos.length >= 2 ? periodPhotos[periodPhotos.length - 1]! : null,
    uniqueExercises: exerciseCounts.size,
    signatureExercise,
  };
}
