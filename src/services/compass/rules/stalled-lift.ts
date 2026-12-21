import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkStalledLift(ctx: CompassDataContext): Finding | null {
  // Sort sessions newest to oldest
  const sessions = [...ctx.sessions]
    .filter((s) => Boolean(s.endedAt))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  if (sessions.length < COMPASS_CONSTANTS.STALLED_LIFT_MIN_SESSIONS) {
    return null;
  }

  // Map exerciseId -> list of top working sets per session (newest to oldest)
  const exerciseHistory = new Map<
    string,
    { name: string; topWeight: number; topReps: number; unit: string }[]
  >();

  for (const session of sessions) {
    for (const ex of session.exercises) {
      const workingSets = ex.sets.filter((s) => !s.warmup && s.weight && s.reps);
      if (workingSets.length === 0) continue;

      let topSet = workingSets[0];
      let maxScore = (topSet.weight || 0) * topSet.reps;

      for (let i = 1; i < workingSets.length; i++) {
        const s = workingSets[i];
        const score = (s.weight || 0) * s.reps;
        if (score > maxScore) {
          maxScore = score;
          topSet = s;
        }
      }

      if (!exerciseHistory.has(ex.exerciseId)) {
        exerciseHistory.set(ex.exerciseId, []);
      }
      exerciseHistory.get(ex.exerciseId)!.push({
        name: ex.name,
        topWeight: topSet.weight || 0,
        topReps: topSet.reps,
        unit: topSet.unit || ctx.weightUnit,
      });
    }
  }

  // Find stalled exercise with longest streak >= 4
  for (const [exerciseId, history] of exerciseHistory.entries()) {
    if (history.length < COMPASS_CONSTANTS.STALLED_LIFT_MIN_SESSIONS) continue;

    const first = history[0];
    let streak = 0;
    for (const entry of history) {
      if (entry.topWeight === first.topWeight && entry.topReps === first.topReps) {
        streak++;
      } else {
        break;
      }
    }

    if (streak >= COMPASS_CONSTANTS.STALLED_LIFT_MIN_SESSIONS) {
      const windowEnd = sessions[0].date || ctx.today;
      const sentence = `${first.name} has held at ${first.topWeight} ${first.unit} × ${first.topReps} for ${streak} sessions.`;
      const evidence = `n = ${streak} consecutive sessions, last 28 days`;

      return {
        id: `stalled-lift:${exerciseId}:${windowEnd}`,
        ruleId: "stalled-lift",
        subject: exerciseId,
        module: "forge",
        sentence,
        evidence,
        importance: 0.75,
        confidence: Math.min(1, streak / 6),
        window: {
          from: sessions[Math.min(sessions.length - 1, streak - 1)].date || ctx.today,
          to: windowEnd,
        },
        action: { label: `See ${first.name}`, route: "/workouts" },
      };
    }
  }

  return null;
}
