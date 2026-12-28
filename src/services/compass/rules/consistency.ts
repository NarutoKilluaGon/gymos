import { addDaysToKey } from "@/utils/date";
import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]!
    : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/**
 * Plain weekly session count compared to the user's own usual
 * (median of the previous 8 weeks). No run/streak to protect.
 * Gate: at least 4 weeks of data and at least 2 planned days per week.
 */
export function checkConsistency(ctx: CompassDataContext): Finding | null {
  const plan = ctx.activePlan;
  if (!plan || !plan.days) return null;

  const plannedWorkoutDays = plan.days.filter((d) => d.exercises && d.exercises.length > 0);
  if (plannedWorkoutDays.length < COMPASS_CONSTANTS.CONSISTENCY_MIN_PLANNED_DAYS_PER_WEEK) {
    return null;
  }

  const finished = ctx.sessions.filter((s) => Boolean(s.endedAt) && Boolean(s.date) && s.date! <= ctx.today);
  if (finished.length === 0) return null;

  // Earliest session must be at least 28 days (4 weeks) before today
  const oldestDate = finished.reduce((min, s) => (s.date! < min ? s.date! : min), finished[0]!.date!);
  const minHistoryCutoff = addDaysToKey(ctx.today, -27);
  if (oldestDate > minHistoryCutoff) return null;

  const thisWeekStart = addDaysToKey(ctx.today, -6);
  const thisWeekCount = finished.filter((s) => s.date! >= thisWeekStart && s.date! <= ctx.today).length;

  // Previous 8 complete 7-day buckets (weeks 1..8 before this week)
  const priorWeeklyCounts: number[] = [];
  for (let w = 1; w <= 8; w++) {
    const end = addDaysToKey(thisWeekStart, -1 - (w - 1) * 7);
    const start = addDaysToKey(end, -6);
    if (end < oldestDate) break;
    priorWeeklyCounts.push(finished.filter((s) => s.date! >= start && s.date! <= end).length);
  }

  if (priorWeeklyCounts.length < 4) return null;

  const usual = median(priorWeeklyCounts);
  const sessionWord = thisWeekCount === 1 ? "session" : "sessions";
  const sentence = `${thisWeekCount} ${sessionWord} this week. Your usual is ${usual}.`;
  const evidence = `n = ${priorWeeklyCounts.length} weeks, last ${priorWeeklyCounts.length * 7} days`;

  return {
    id: `consistency::${ctx.today}`,
    ruleId: "consistency",
    module: "forge",
    sentence,
    evidence,
    importance: 0.65,
    confidence: Math.min(1, priorWeeklyCounts.length / 8),
    window: {
      from: addDaysToKey(thisWeekStart, -priorWeeklyCounts.length * 7),
      to: ctx.today,
    },
    action: { label: "Open Forge", route: "/workouts" },
  };
}
