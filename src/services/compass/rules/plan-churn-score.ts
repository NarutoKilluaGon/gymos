import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import type { CompassDataContext, Finding } from "../types";

const CHURN_EVENTS = new Set([
  "plan.created",
  "plan.activated",
  "plan.day.edited",
  "routine.updated",
  "target.changed",
  "northstar.changed",
]);

export function checkPlanChurnScore(ctx: CompassDataContext): Finding | null {
  const cutoff = addDaysToKey(ctx.today, -30);
  const churnEvents = ctx.events.filter((ev) => {
    if (!CHURN_EVENTS.has(ev.type)) return false;
    const day = dateKeyFromTimestamp(ev.timestamp);
    return Boolean(day && day >= cutoff && day <= ctx.today);
  });

  if (churnEvents.length < 5) return null;

  return {
    id: `plan-churn-score::${ctx.today}`,
    ruleId: "plan-churn-score",
    module: "forge",
    sentence: `Plans or targets changed ${churnEvents.length} times in 30 days; holding steady makes trends clearer.`,
    evidence: `n = ${churnEvents.length} plan/target changes, last 30 days`,
    importance: 0.68,
    confidence: Math.min(1, churnEvents.length / 8),
    window: { from: cutoff, to: ctx.today },
    action: { label: "Open Forge", route: "/workouts" },
  };
}
