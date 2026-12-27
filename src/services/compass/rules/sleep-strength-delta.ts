import { addDaysToKey } from "@/utils/date";
import { sessionVolumeKg } from "@/services/forge/load";
import type { CompassDataContext, Finding } from "../types";

export function checkSleepStrengthDelta(ctx: CompassDataContext): Finding | null {
  const cutoff = addDaysToKey(ctx.today, -60);
  const sessions = ctx.sessions.filter((s) => Boolean(s.endedAt) && s.date && s.date >= cutoff);

  const shortVols: number[] = [];
  const fullVols: number[] = [];

  for (const s of sessions) {
    const activity = ctx.dailyActivities[s.date!];
    const sleepEntries = activity?.sleep ?? [];
    if (sleepEntries.length === 0) continue;

    const totalMs = sleepEntries.reduce((sum, entry) => {
      if (!entry.endedAt) return sum;
      return sum + Math.max(0, new Date(entry.endedAt).getTime() - new Date(entry.startedAt).getTime());
    }, 0);
    const hours = totalMs / 3_600_000;
    const vol = sessionVolumeKg(s);
    if (hours <= 0 || vol <= 0) continue;

    if (hours < 6.5) shortVols.push(vol);
    else if (hours >= 7.5) fullVols.push(vol);
  }

  if (shortVols.length < 3 || fullVols.length < 3) return null;

  const shortAvg = shortVols.reduce((a, b) => a + b, 0) / shortVols.length;
  const fullAvg = fullVols.reduce((a, b) => a + b, 0) / fullVols.length;
  const pctDiff = Math.round(((shortAvg - fullAvg) / fullAvg) * 100);

  if (Math.abs(pctDiff) < 8) return null;

  return {
    id: `sleep-strength-delta::${ctx.today}`,
    ruleId: "sleep-strength-delta",
    module: "sleep",
    sentence: `Session volume averaged ${Math.abs(pctDiff)}% ${pctDiff < 0 ? "lower" : "higher"} after under 6.5h sleep vs 7.5h+.`,
    evidence: `n = ${shortVols.length} short-sleep & ${fullVols.length} full-sleep sessions, last 60 days`,
    importance: 0.8,
    confidence: Math.min(1, (shortVols.length + fullVols.length) / 14),
    window: { from: cutoff, to: ctx.today },
    action: { label: "Open Sleep", route: "/sleep" },
  };
}
