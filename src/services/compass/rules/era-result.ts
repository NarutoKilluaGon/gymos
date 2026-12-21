import { sessionVolumeKg } from "@/services/forge/load";
import { dateKeyFromTimestamp, toDateKey } from "@/utils/date";
import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkEraResult(ctx: CompassDataContext): Finding | null {
  const eraEvents = ctx.events
    .filter(
      (e) =>
        e.type === "plan.activated" ||
        e.type === "supplement.created" ||
        e.type === "supplement.archived" ||
        e.type === "target.changed" ||
        e.type === "deload.toggled",
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  if (eraEvents.length === 0) return null;

  for (const event of eraEvents) {
    const eventDate =
      dateKeyFromTimestamp(event.timestamp) ?? event.timestamp.slice(0, 10);
    const eventTime = new Date(event.timestamp).getTime();

    // Look at 14 calendar days before vs 14 calendar days after, in local
    // keys — the same keys sessions are stored under.
    const beforeCutoffDate = toDateKey(new Date(eventTime - 14 * 86_400_000));
    const afterCutoffDate = toDateKey(new Date(eventTime + 14 * 86_400_000));

    // 1. Workout Volume
    const sessionsBefore = ctx.sessions.filter((s) => {
      if (!s.endedAt) return false;
      const d = s.date || (s.startedAt ? s.startedAt.slice(0, 10) : "");
      return d >= beforeCutoffDate && d < eventDate;
    });
    const sessionsAfter = ctx.sessions.filter((s) => {
      if (!s.endedAt) return false;
      const d = s.date || (s.startedAt ? s.startedAt.slice(0, 10) : "");
      return d >= eventDate && d <= afterCutoffDate;
    });

    if (
      sessionsBefore.length >= COMPASS_CONSTANTS.ERA_RESULT_MIN_POINTS_EACH_SIDE &&
      sessionsAfter.length >= COMPASS_CONSTANTS.ERA_RESULT_MIN_POINTS_EACH_SIDE
    ) {
      const volBefore =
        sessionsBefore.reduce((sum, s) => sum + sessionVolumeKg(s), 0) /
        sessionsBefore.length;
      const volAfter =
        sessionsAfter.reduce((sum, s) => sum + sessionVolumeKg(s), 0) /
        sessionsAfter.length;

      if (volBefore > 0) {
        const diffPct = Math.round(((volAfter - volBefore) / volBefore) * 100);
        if (Math.abs(diffPct) >= 5) {
          const sign = diffPct > 0 ? "+" : "";
          let summary = "plan change";
          if (event.type === "supplement.created") summary = "starting supplement";
          if (event.type === "supplement.archived") summary = "stopping supplement";
          if (event.type === "target.changed") summary = "target update";
          if (event.type === "deload.toggled") summary = "deload";

          const sentence = `Workout volume shifted by ${sign}${diffPct}% after ${summary}. A comparison, not a cause.`;
          const evidence = `n = ${sessionsBefore.length} before, ${sessionsAfter.length} after`;

          return {
            id: `era-result:${event.id}:${ctx.today}`,
            ruleId: "era-result",
            subject: event.id,
            module: "forge",
            sentence,
            evidence,
            importance: 0.85,
            confidence: Math.min(1, (sessionsBefore.length + sessionsAfter.length) / 16),
            window: {
              from: beforeCutoffDate,
              to: afterCutoffDate,
            },
          };
        }
      }
    }
  }

  return null;
}
