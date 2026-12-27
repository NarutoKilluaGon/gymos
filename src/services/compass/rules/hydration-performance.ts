import { addDaysToKey } from "@/utils/date";
import { sessionVolumeKg } from "@/services/forge/load";
import type { CompassDataContext, Finding } from "../types";

export function checkHydrationPerformance(ctx: CompassDataContext): Finding | null {
  const cutoff = addDaysToKey(ctx.today, -45);
  const sessions = ctx.sessions.filter((s) => Boolean(s.endedAt) && s.date && s.date >= cutoff);

  const lowWater: number[] = [];
  const hydrated: number[] = [];

  for (const s of sessions) {
    const waterMl = (ctx.dailyActivities[s.date!]?.water ?? []).reduce(
      (sum, w) => sum + (w.amountMl ?? 0),
      0,
    );
    const vol = sessionVolumeKg(s);
    if (waterMl <= 0 || vol <= 0) continue;

    if (waterMl < 1800) lowWater.push(vol);
    else if (waterMl >= 2500) hydrated.push(vol);
  }

  if (lowWater.length < 3 || hydrated.length < 3) return null;

  const lowAvg = lowWater.reduce((a, b) => a + b, 0) / lowWater.length;
  const highAvg = hydrated.reduce((a, b) => a + b, 0) / hydrated.length;
  const pct = Math.round(((highAvg - lowAvg) / lowAvg) * 100);
  if (Math.abs(pct) < 8) return null;

  return {
    id: `hydration-performance::${ctx.today}`,
    ruleId: "hydration-performance",
    module: "forge",
    sentence: `Training volume averaged ${Math.abs(pct)}% ${pct > 0 ? "higher" : "lower"} on days above 2.5L water vs under 1.8L.`,
    evidence: `n = ${lowWater.length} low-water & ${hydrated.length} hydrated sessions, last 45 days`,
    importance: 0.6,
    confidence: Math.min(1, (lowWater.length + hydrated.length) / 12),
    window: { from: cutoff, to: ctx.today },
    action: { label: "Open Water", route: "/water" },
  };
}
