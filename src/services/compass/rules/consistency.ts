import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkConsistency(ctx: CompassDataContext): Finding | null {
  const plan = ctx.activePlan;
  if (!plan || !plan.days) return null;

  const plannedWorkoutDays = plan.days.filter((d) => d.exercises && d.exercises.length > 0);
  if (plannedWorkoutDays.length < COMPASS_CONSTANTS.CONSISTENCY_MIN_PLANNED_DAYS_PER_WEEK) {
    return null;
  }

  // Find finished sessions in last 28 days
  const cutoff = new Date(new Date(ctx.today).getTime() - 28 * 86_400_000).toISOString().slice(0, 10);
  const sessions = [...ctx.sessions]
    .filter((s) => Boolean(s.endedAt) && s.date && s.date >= cutoff)
    .sort((a, b) => a.date!.localeCompare(b.date!));

  if (sessions.length < 4) return null;

  // Compute gaps between sessions
  const gapsDays: number[] = [];
  for (let i = 1; i < sessions.length; i++) {
    const prev = new Date(sessions[i - 1].date!).getTime();
    const curr = new Date(sessions[i].date!).getTime();
    const diffDays = Math.round((curr - prev) / 86_400_000);
    if (diffDays >= 1 && diffDays <= 14) {
      gapsDays.push(diffDays);
    }
  }

  if (gapsDays.length < 3) return null;

  // Usual gap is median gap
  gapsDays.sort((a, b) => a - b);
  const mid = Math.floor(gapsDays.length / 2);
  const usualGap = gapsDays.length % 2 !== 0 ? gapsDays[mid] : Math.round((gapsDays[mid - 1] + gapsDays[mid]) / 2);

  // Current gap since latest session
  const lastSessionDate = sessions[sessions.length - 1].date!;
  const currentGap = Math.round((new Date(ctx.today).getTime() - new Date(lastSessionDate).getTime()) / 86_400_000);

  if (currentGap >= Math.round(usualGap * COMPASS_CONSTANTS.CONSISTENCY_GAP_RATIO) && currentGap >= 3) {
    const sentence = `It has been ${currentGap} days since your last session; your typical gap is ${usualGap} days.`;
    const evidence = `n = ${sessions.length} sessions across last 28 days`;

    return {
      id: `consistency::${ctx.today}`,
      ruleId: "consistency",
      module: "forge",
      sentence,
      evidence,
      importance: 0.8,
      confidence: Math.min(1, sessions.length / 12),
      window: {
        from: cutoff,
        to: ctx.today,
      },
      action: { label: "Open Forge", route: "/workouts" },
    };
  }

  return null;
}
