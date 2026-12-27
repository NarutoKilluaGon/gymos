import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import type { CompassDataContext, Finding } from "../types";

export function checkWeekendMacroDrift(ctx: CompassDataContext): Finding | null {
  const cutoff = addDaysToKey(ctx.today, -35);
  const byDay = new Map<string, number>();

  for (const ev of ctx.events) {
    if (ev.type !== "meal.logged") continue;
    const day = dateKeyFromTimestamp(ev.timestamp);
    if (!day || day < cutoff || day > ctx.today) continue;
    const kcal = Number(ev.payload?.calories ?? 0);
    if (kcal > 0) byDay.set(day, (byDay.get(day) ?? 0) + kcal);
  }

  const weekdayTotals: number[] = [];
  const weekendTotals: number[] = [];

  for (const [day, kcal] of byDay.entries()) {
    if (kcal < 600) continue;
    const dow = new Date(`${day}T12:00:00`).getDay();
    if (dow === 0 || dow === 6) weekendTotals.push(kcal);
    else weekdayTotals.push(kcal);
  }

  if (weekdayTotals.length < 6 || weekendTotals.length < 3) return null;

  const wdAvg = weekdayTotals.reduce((a, b) => a + b, 0) / weekdayTotals.length;
  const weAvg = weekendTotals.reduce((a, b) => a + b, 0) / weekendTotals.length;
  const diff = Math.round(weAvg - wdAvg);

  if (Math.abs(diff) < 300) return null;

  return {
    id: `weekend-macro-drift::${ctx.today}`,
    ruleId: "weekend-macro-drift",
    module: "nourish",
    sentence: `Weekend intake averages ${Math.abs(diff)} kcal/day ${diff > 0 ? "above" : "below"} weekdays.`,
    evidence: `n = ${weekdayTotals.length} weekdays & ${weekendTotals.length} weekend days, last 35 days`,
    importance: 0.66,
    confidence: Math.min(1, (weekdayTotals.length + weekendTotals.length) / 20),
    window: { from: cutoff, to: ctx.today },
    action: { label: "View Insights", route: "/nutrition" },
  };
}
