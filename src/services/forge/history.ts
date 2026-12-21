import { resolveMeasurementKind } from "@/services/data-contract";
import {
  bestSet,
  isTimedExercise,
  isWorkSet,
  setDurationSec,
  setPerformanceScore,
  workSets,
  type WeightUnit,
} from "@/services/forge/load";
import type {
  PersonalRecord,
  SessionPr,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from "@/types/gymos";
import { dateKeyFromTimestamp } from "@/utils/date";

/** The local day a session belongs to. */
export function sessionDate(session: WorkoutSession): string {
  return session.date ?? dateKeyFromTimestamp(session.startedAt) ?? "";
}

/** Chronological ordering key: day, then start time. */
export function sortKey(session: WorkoutSession): string {
  const start = new Date(session.startedAt).getTime();

  return `${sessionDate(session)}|${String(Number.isFinite(start) ? start : 0).padStart(14, "0")}`;
}

export const sortSessions = (
  sessions: readonly WorkoutSession[],
): WorkoutSession[] =>
  [...sessions].sort((a, b) => {
    const left = sortKey(a);
    const right = sortKey(b);

    return left < right ? -1 : left > right ? 1 : 0;
  });

/**
 * Sessions that have an `endedAt`, in chronological order. "Finished" is a
 * lifecycle fact only: a finished session may hold nothing (no completed
 * work, warm-ups only). Use it where the lifecycle is what matters (PR
 * derivation and ordering). Anything that *counts or lists workouts* must use
 * `completedSessions` / `isCompletedWorkout` instead.
 */
export const finishedSessions = (
  sessions: readonly WorkoutSession[],
): WorkoutSession[] =>
  sortSessions(sessions.filter((session) => session.endedAt));

/**
 * The one definition of a *completed* workout, shared by every consumer that
 * counts workouts (streak, heatmap, weekly/monthly stats, History,
 * Today, Timeline). It was finished (`endedAt`) AND holds something real: at
 * least one completed non-warm-up set (`isWorkSet`, the rule volume, PRs and
 * the grid use) or meaningful cardio (an entry with a positive duration).
 * Merely started, reopened, warm-up-only or empty sessions do not count.
 * Tolerates malformed stored records (missing arrays) by reading them as empty.
 */
export function isCompletedWorkout(
  workout: WorkoutSession | undefined,
): boolean {
  if (!workout || typeof workout !== "object") return false;
  if (!workout.endedAt) return false;

  const hasWorkSet =
    Array.isArray(workout.exercises) &&
    workout.exercises.some(
      (exercise) =>
        Array.isArray(exercise?.sets) &&
        exercise.sets.some((set) => Boolean(set) && isWorkSet(set)),
    );

  if (hasWorkSet) return true;

  return (
    Array.isArray(workout.cardio) &&
    workout.cardio.some(
      (entry) =>
        Boolean(entry) &&
        Number.isFinite(entry.durationMin) &&
        entry.durationMin > 0,
    )
  );
}

/** Completed workouts (see `isCompletedWorkout`), in chronological order. */
export const completedSessions = (
  sessions: readonly WorkoutSession[],
): WorkoutSession[] => sortSessions(sessions.filter(isCompletedWorkout));

/** Finished sessions strictly before `session`, oldest first. */
export function sessionsBefore(
  sessions: readonly WorkoutSession[],
  session: WorkoutSession,
): WorkoutSession[] {
  const key = sortKey(session);

  return finishedSessions(sessions).filter(
    (other) => other.id !== session.id && sortKey(other) < key,
  );
}

/** Sets from the most recent earlier session that did this exercise. */
export function previousSets(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
  session: WorkoutSession,
): {
  session: WorkoutSession;
  exercise: WorkoutExercise;
  sets: WorkoutSet[];
} | null {
  const earlier = sessionsBefore(sessions, session).reverse();

  for (const other of earlier) {
    for (const exercise of other.exercises) {
      if (exercise.exerciseId !== exerciseId) continue;

      const sets = workSets(exercise);

      if (sets.length > 0) return { session: other, exercise, sets };
    }
  }

  return null;
}

/** Every finished performance of an exercise, oldest first. */
export function exerciseHistory(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
): { session: WorkoutSession; exercise: WorkoutExercise }[] {
  return finishedSessions(sessions).flatMap((session) =>
    session.exercises
      .filter(
        (exercise) =>
          exercise.exerciseId === exerciseId && workSets(exercise).length > 0,
      )
      .map((exercise) => ({ session, exercise })),
  );
}

function comparablePerformanceValue(
  session: Pick<WorkoutSession, "bodyweightKg">,
  exercise: Pick<WorkoutExercise, "bodyweight" | "loadType" | "measurementKind">,
  set: WorkoutSet,
): { kind: string; value: number } {
  const perf = setPerformanceScore(session, exercise, set);
  // R08: For pure bodyweight exercises with NO added load, compare reps directly
  // so logging a bodyweight number for the first time never turns the same
  // 10 reps into a fake strength PR.
  if (
    exercise.bodyweight &&
    (set.weight ?? 0) === 0 &&
    resolveMeasurementKind(exercise) === "bodyweight_reps"
  ) {
    return { kind: "reps", value: Math.max(0, set.reps) };
  }
  return perf;
}

/** Best comparable score any of these sessions reached on an exercise (0 = none).
 *  Skips exercises whose measurement kind does not match `expectedKind`. */
function bestScoreOn(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
  expectedKind?: ReturnType<typeof resolveMeasurementKind>,
): number {
  let best = 0;

  for (const other of sessions) {
    for (const done of other.exercises) {
      if (done.exerciseId !== exerciseId) continue;
      if (
        expectedKind &&
        resolveMeasurementKind(done) !== expectedKind
      ) {
        continue;
      }

      for (const set of workSets(done)) {
        const perf = comparablePerformanceValue(other, done, set);
        if (perf.kind !== "none") {
          best = Math.max(best, perf.value);
        }
      }
    }
  }

  return best;
}

/**
 * Exercises where this session's best set beat everything done before.
 * An exercise with no earlier history can't be a PR (there is nothing to
 * beat), so a first-ever session never reports a false record. Its best set
 * still becomes the stored record: see `personalRecords`.
 * Never uses assumed bodyweight to announce a record.
 */
export function detectPrs(
  sessions: readonly WorkoutSession[],
  session: WorkoutSession,
  unit: WeightUnit = "kg",
): SessionPr[] {
  const earlier = sessionsBefore(sessions, session);
  const prs: SessionPr[] = [];

  for (const exercise of session.exercises) {
    const best = bestSet(session, exercise);

    if (!best) continue;

    // Never announce a bodyweight load PR when bodyweight was not recorded.
    if (
      exercise.bodyweight &&
      typeof session.bodyweightKg !== "number" &&
      (best.weight ?? 0) === 0
    ) {
      continue;
    }

    const kind = resolveMeasurementKind(exercise);
    const perf = comparablePerformanceValue(session, exercise, best);
    if (perf.kind === "none") continue;

    const previousBest = bestScoreOn(earlier, exercise.exerciseId, kind);

    if (previousBest > 0 && perf.value > previousBest) {
      prs.push({
        exerciseId: exercise.exerciseId,
        weight: isTimedExercise(exercise) ? 0 : (best.weight ?? 0),
        reps: isTimedExercise(exercise)
          ? (setDurationSec(exercise, best) ?? best.reps)
          : best.reps,
        unit: best.unit ?? unit,
      });
    }
  }

  return prs;
}

/**
 * The stored "best set per exercise", derived from finished sessions with
 * the same scoring as `detectPrs`. Deriving it (rather than patching it as
 * sessions finish) means the first qualifying performance of an exercise is
 * recorded, a lower or backdated session can never replace a better one, and
 * deleting or reopening a session drops whatever record only it held.
 * Ties keep the earliest performance.
 */
export function personalRecords(
  sessions: readonly WorkoutSession[],
  unit: WeightUnit = "kg",
): Record<string, PersonalRecord> {
  const best: Record<string, { points: number; record: PersonalRecord }> = {};

  for (const session of finishedSessions(sessions)) {
    for (const exercise of session.exercises) {
      const set = bestSet(session, exercise);

      if (!set) continue;

      const perf = setPerformanceScore(session, exercise, set);

      if (perf.kind === "none" || perf.value <= 0) continue;

      const current = best[exercise.exerciseId];

      if (current && perf.value <= current.points) continue;

      best[exercise.exerciseId] = {
        points: perf.value,
        record: {
          exerciseId: exercise.exerciseId,
          weight: isTimedExercise(exercise) ? 0 : (set.weight ?? 0),
          reps: isTimedExercise(exercise)
            ? (setDurationSec(exercise, set) ?? set.reps)
            : set.reps,
          unit: set.unit ?? unit,
          timestamp: session.endedAt ?? session.startedAt,
        },
      };
    }
  }

  return Object.fromEntries(
    Object.entries(best).map(([id, entry]) => [id, entry.record]),
  );
}

const samePrs = (a: readonly SessionPr[], b: readonly SessionPr[]): boolean => {
  const key = (list: readonly SessionPr[]) =>
    JSON.stringify(
      [...list].sort((x, y) => x.exerciseId.localeCompare(y.exerciseId)),
    );

  return key(a) === key(b);
};

/**
 * Corrected `prs` for finished sessions that come after a session which was
 * deleted, reopened, just finished or edited while finished. A record is
 * judged against everything before it, so changing the past can add or remove
 * later records. Only the given exercises are re-judged and only changed
 * sessions are returned.
 *
 * `edited` names a finished session whose own sets were changed: it is
 * re-judged too (even though it is not after itself) and its stamped records
 * are replaced by what it now holds, not kept, since the stamp may be stale.
 */
export function recomputeSessionPrs(
  sessions: readonly WorkoutSession[],
  after: string,
  exerciseIds: ReadonlySet<string>,
  edited?: string,
): Map<string, SessionPr[]> {
  const changes = new Map<string, SessionPr[]>();

  if (exerciseIds.size === 0) return changes;

  for (const session of finishedSessions(sessions)) {
    const isEdited = session.id === edited;

    if (!isEdited && sortKey(session) <= after) continue;
    // The edited session is always re-judged: it may have just lost every
    // exercise it had a stamped record on.
    if (
      !isEdited &&
      !session.exercises.some((e) => exerciseIds.has(e.exerciseId))
    ) {
      continue;
    }

    const current = session.prs ?? [];
    const next = [
      ...current.filter((pr) => !exerciseIds.has(pr.exerciseId)),
      ...detectPrs(sessions, session)
        .filter((pr) => exerciseIds.has(pr.exerciseId))
        // Still a record: keep what was stamped rather than rewrite it
        // (unless this is the edited session, whose stamp may be stale).
        .map((pr) =>
          isEdited
            ? pr
            : (current.find((old) => old.exerciseId === pr.exerciseId) ?? pr),
        ),
    ];

    if (!samePrs(current, next)) changes.set(session.id, next);
  }

  return changes;
}

/** Completed workouts in the window of the last `days` days. */
export function sessionsInLast(
  sessions: readonly WorkoutSession[],
  days: number,
  now: Date,
): WorkoutSession[] {
  return completedSessions(sessions).filter((session) => {
    const day = new Date(`${sessionDate(session)}T12:00:00`).getTime();

    return (now.getTime() - day) / 86_400_000 < days;
  });
}
