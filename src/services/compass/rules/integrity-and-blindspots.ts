import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import type { CompassDataContext, Finding } from "../types";

export function checkIntegrityAndBlindspots(ctx: CompassDataContext): Finding | null {
  const cutoff = addDaysToKey(ctx.today, -21);

  let outlierMeals = 0;
  for (const ev of ctx.events) {
    if (ev.type !== "meal.logged") continue;
    const day = dateKeyFromTimestamp(ev.timestamp);
    if (!day || day < cutoff || day > ctx.today) continue;
    const kcal = Number(ev.payload?.calories ?? 0);
    if (kcal > 5000) outlierMeals++;
  }

  if (outlierMeals > 0) {
    return {
      id: `integrity-and-blindspots:outliers:${ctx.today}`,
      ruleId: "integrity-and-blindspots",
      subject: "outliers",
      module: "nourish",
      sentence: `${outlierMeals} logged meal${outlierMeals === 1 ? "" : "s"} exceeded 5,000 kcal in the last 3 weeks — worth a quick check.`,
      evidence: `n = ${outlierMeals} outlier entries, last 21 days`,
      importance: 0.9,
      confidence: 0.95,
      window: { from: cutoff, to: ctx.today },
      action: { label: "Review Nourish", route: "/nutrition" },
    };
  }

  const weighIns = ctx.measurements.filter((m) => {
    const day = (m.date ?? m.timestamp).slice(0, 10);
    return m.type === "weight" && day >= cutoff && day <= ctx.today;
  }).length;
  const meals = ctx.events.filter((ev) => {
    if (ev.type !== "meal.logged") return false;
    const day = dateKeyFromTimestamp(ev.timestamp);
    return Boolean(day && day >= cutoff && day <= ctx.today);
  }).length;

  if (meals >= 10 && weighIns === 0) {
    return {
      id: `integrity-and-blindspots:weights:${ctx.today}`,
      ruleId: "integrity-and-blindspots",
      subject: "weights",
      module: "body",
      sentence: `You logged meals on ${meals} occasions without a weigh-in; 2 weigh-ins/week unlocks adaptive TDEE.`,
      evidence: `n = ${meals} meals & 0 weigh-ins, last 21 days`,
      importance: 0.58,
      confidence: 0.85,
      window: { from: cutoff, to: ctx.today },
      action: { label: "Log Weight", route: "/body" },
    };
  }

  return null;
}
