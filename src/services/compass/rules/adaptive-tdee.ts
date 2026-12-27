import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import { computeAdaptiveTdee } from "@/services/nourish/adaptive-tdee";
import type { CompassDataContext, Finding } from "../types";

export function checkAdaptiveTdee(ctx: CompassDataContext): Finding | null {
  const cutoff = addDaysToKey(ctx.today, -28);

  const intakesByDay = new Map<string, number>();
  for (const ev of ctx.events) {
    if (ev.type !== "meal.logged") continue;
    const day = dateKeyFromTimestamp(ev.timestamp);
    if (!day || day < cutoff || day > ctx.today) continue;
    const kcal = Number(ev.payload?.calories ?? 0);
    if (kcal > 0) intakesByDay.set(day, (intakesByDay.get(day) ?? 0) + kcal);
  }

  const weights = ctx.measurements
    .filter((m) => {
      const day = (m.date ?? m.timestamp).slice(0, 10);
      return m.type === "weight" && day >= cutoff && day <= ctx.today;
    })
    .map((m) => ({
      key: (m.date ?? m.timestamp).slice(0, 10),
      kg: m.unit === "lb" ? m.value * 0.45359237 : m.value,
    }));

  const result = computeAdaptiveTdee({
    intakes: Array.from(intakesByDay.entries()).map(([key, kcal]) => ({ key, kcal })),
    weights,
  });

  if (!result.ready) return null;

  const targetDiff = ctx.calorieTarget > 0 ? Math.abs(result.maintenanceKcal - ctx.calorieTarget) : 0;
  if (targetDiff < 180) return null;

  return {
    id: `adaptive-tdee::${ctx.today}`,
    ruleId: "adaptive-tdee",
    module: "nourish",
    sentence: `Recent intake and weight trend point near ${result.maintenanceKcal} kcal/day maintenance (target ${ctx.calorieTarget}).`,
    evidence: `n = ${intakesByDay.size} food days & ${weights.length} weigh-ins, last ${result.spanDays} days`,
    importance: 0.85,
    confidence: result.confidence,
    window: { from: cutoff, to: ctx.today },
    action: { label: "Open Nourish", route: "/nutrition" },
  };
}
