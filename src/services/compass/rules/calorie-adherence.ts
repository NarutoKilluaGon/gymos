import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkCalorieAdherence(ctx: CompassDataContext): Finding | null {
  const target = ctx.calorieTarget;
  if (!target || target <= 0) return null;

  const todayMs = new Date(ctx.today).getTime();
  let loggedDaysCount = 0;
  let onTargetCount = 0;

  for (let i = 0; i < 14; i++) {
    const d = new Date(todayMs - i * 86_400_000);
    const dateKey = d.toISOString().slice(0, 10);
    const activity = ctx.dailyActivities[dateKey];
    if (!activity || !activity.meals || activity.meals.length === 0) continue;

    let dayCalories = 0;
    for (const m of activity.meals) {
      dayCalories += m.calories || 0;
    }

    if (dayCalories <= 0) continue;

    loggedDaysCount++;
    const diffPct = Math.abs(dayCalories - target) / target * 100;
    if (diffPct <= COMPASS_CONSTANTS.CALORIE_ADHERENCE_TARGET_TOLERANCE_PCT) {
      onTargetCount++;
    }
  }

  if (loggedDaysCount < COMPASS_CONSTANTS.CALORIE_ADHERENCE_MIN_DAYS) {
    return null;
  }

  const sentence = `Logged calories stayed within 10% of target on ${onTargetCount} of ${loggedDaysCount} days.`;
  const evidence = `n = ${loggedDaysCount} logged days, last 14 days`;

  return {
    id: `calorie-adherence::${ctx.today}`,
    ruleId: "calorie-adherence",
    module: "nourish",
    sentence,
    evidence,
    importance: 0.65,
    confidence: Math.min(1, loggedDaysCount / 14),
    window: {
      from: new Date(todayMs - 13 * 86_400_000).toISOString().slice(0, 10),
      to: ctx.today,
    },
    action: { label: "Open Nourish", route: "/nutrition" },
  };
}
