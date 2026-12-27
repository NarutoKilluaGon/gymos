import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkSessionLengthDrift(ctx: CompassDataContext): Finding | null {
  const sessions = [...ctx.sessions]
    .filter((s) => Boolean(s.endedAt) && s.durationMs && s.durationMs > 0)
    .sort(
      (a, b) =>
        new Date(b.date || b.startedAt || 0).getTime() -
        new Date(a.date || a.startedAt || 0).getTime(),
    );

  if (sessions.length < COMPASS_CONSTANTS.SESSION_LENGTH_DRIFT_SESSIONS_EACH * 2) {
    return null;
  }

  const recentDurations = sessions
    .slice(0, 4)
    .map((s) => s.durationMs!)
    .sort((a, b) => a - b);
  const priorDurations = sessions
    .slice(4, 8)
    .map((s) => s.durationMs!)
    .sort((a, b) => a - b);

  const recentMedian = (recentDurations[1] + recentDurations[2]) / 2;
  const priorMedian = (priorDurations[1] + priorDurations[2]) / 2;

  if (priorMedian <= 0) return null;

  const diffPct = Math.abs(recentMedian - priorMedian) / priorMedian * 100;

  if (diffPct < COMPASS_CONSTANTS.SESSION_LENGTH_DRIFT_DIFF_PCT) {
    return null;
  }

  const recentMin = Math.round(recentMedian / 60_000);
  const priorMin = Math.round(priorMedian / 60_000);
  const sentence = `Session duration shifted from ${priorMin} min to ${recentMin} min over your last 4 sessions.`;
  const evidence = `n = 4 vs 4 sessions`;

  return {
    id: `session-length-drift::${ctx.today}`,
    ruleId: "session-length-drift",
    module: "forge",
    sentence,
    evidence,
    importance: 0.6,
    confidence: 0.8,
    window: {
      from: sessions[7].date || ctx.today,
      to: sessions[0].date || ctx.today,
    },
  };
}
