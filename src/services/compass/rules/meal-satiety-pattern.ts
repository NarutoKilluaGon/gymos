import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import type { CompassDataContext, Finding } from "../types";

export function checkMealSatietyPattern(ctx: CompassDataContext): Finding | null {
  const cutoff = addDaysToKey(ctx.today, -30);
  const byHourBucket = new Map<string, { count: number; totalKcal: number }>();

  for (const ev of ctx.events) {
    if (ev.type !== "meal.logged") continue;
    const day = dateKeyFromTimestamp(ev.timestamp);
    if (!day || day < cutoff || day > ctx.today) continue;
    const kcal = Number(ev.payload?.calories ?? 0);
    if (kcal <= 0) continue;

    const hour = new Date(ev.timestamp).getHours();
    const bucket = hour < 11 ? "morning" : hour < 16 ? "midday" : hour < 21 ? "evening" : "late night";
    const cur = byHourBucket.get(bucket) ?? { count: 0, totalKcal: 0 };
    byHourBucket.set(bucket, { count: cur.count + 1, totalKcal: cur.totalKcal + kcal });
  }

  const totalMeals = Array.from(byHourBucket.values()).reduce((s, v) => s + v.count, 0);
  if (totalMeals < 12) return null;

  const late = byHourBucket.get("late night");
  if (!late || late.count < 4) return null;

  const lateShare = Math.round((late.count / totalMeals) * 100);
  if (lateShare < 25) return null;

  return {
    id: `meal-satiety-pattern::${ctx.today}`,
    ruleId: "meal-satiety-pattern",
    module: "nourish",
    sentence: `${lateShare}% of your logged meals happen after 9 pm (avg ${Math.round(late.totalKcal / late.count)} kcal).`,
    evidence: `n = ${late.count} late meals out of ${totalMeals} logged, last 30 days`,
    importance: 0.52,
    confidence: Math.min(1, totalMeals / 30),
    window: { from: cutoff, to: ctx.today },
    action: { label: "Open Nourish", route: "/nutrition" },
  };
}
