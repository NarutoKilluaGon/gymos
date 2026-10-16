import { buildCatalog } from "@/services/forge/catalog";
import { muscleBalance } from "@/services/forge/balance";
import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkVolumeBalance(ctx: CompassDataContext): Finding | null {
  const cutoff = new Date(new Date(ctx.today).getTime() - 28 * 86_400_000).toISOString().slice(0, 10);
  const recentSessions = ctx.sessions.filter(
    (s) => Boolean(s.endedAt) && s.date && s.date >= cutoff,
  );

  if (recentSessions.length < COMPASS_CONSTANTS.VOLUME_BALANCE_MIN_SESSIONS) {
    return null;
  }

  const catalog = buildCatalog([]);
  const shares = muscleBalance(recentSessions, catalog, 28, new Date(ctx.today));
  // Filter active groups with at least some work sets
  const activeShares = shares.filter((s) => s.sets > 0);
  if (activeShares.length < 3) return null;

  const totalSets = activeShares.reduce((a, b) => a + b.sets, 0);
  const avgSetsPerGroup = totalSets / activeShares.length;

  // Find most under-represented group
  let lowestGroup: (typeof activeShares)[0] | null = null;
  let lowestRatio = 1.0;

  for (const group of activeShares) {
    const ratio = group.sets / avgSetsPerGroup;
    if (ratio < COMPASS_CONSTANTS.VOLUME_BALANCE_MIN_RATIO && ratio < lowestRatio) {
      lowestRatio = ratio;
      lowestGroup = group;
    }
  }

  if (lowestGroup) {
    const pct = Math.round(lowestRatio * 100);
    const groupName = lowestGroup.group.charAt(0).toUpperCase() + lowestGroup.group.slice(1);
    const sentence = `${groupName} volume was ${pct}% of your average muscle group over the last 4 weeks.`;
    const evidence = `n = ${recentSessions.length} sessions, last 28 days`;

    return {
      id: `volume-balance:${lowestGroup.group}:${ctx.today}`,
      ruleId: "volume-balance",
      subject: lowestGroup.group,
      module: "forge",
      sentence,
      evidence,
      importance: 0.7,
      confidence: Math.min(1, recentSessions.length / 14),
      window: {
        from: cutoff,
        to: ctx.today,
      },
    };
  }

  return null;
}
