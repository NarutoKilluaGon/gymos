import { addDaysToKey } from "@/utils/date";
import type { CompassDataContext, Finding } from "../types";

export function checkCardioInterference(ctx: CompassDataContext): Finding | null {
  const cutoff = addDaysToKey(ctx.today, -30);
  const recent = ctx.sessions.filter((s) => Boolean(s.endedAt) && s.date && s.date >= cutoff);

  let overlapDays = 0;
  let heavyCardioCount = 0;

  for (const s of recent) {
    const cardioEntries = s.cardio ?? [];
    const totalMin = cardioEntries.reduce((sum, c) => sum + (c.durationMin ?? 0), 0);
    if (totalMin >= 30) {
      heavyCardioCount++;
      const hasLower = s.exercises.some((ex) =>
        /squat|deadlift|leg|lunge|calf|hamstring|quad|rdl/i.test(ex.name),
      );
      if (hasLower) overlapDays++;
    }
  }

  if (overlapDays < 2) return null;

  return {
    id: `cardio-interference::${ctx.today}`,
    ruleId: "cardio-interference",
    module: "forge",
    sentence: `${overlapDays} lower-body sessions shared the same day as 30+ min cardio; spacing them may feel fresher.`,
    evidence: `n = ${overlapDays} overlap days (${heavyCardioCount} long cardio days), last 30 days`,
    importance: 0.56,
    confidence: Math.min(1, overlapDays / 5),
    window: { from: cutoff, to: ctx.today },
    action: { label: "Open Forge", route: "/workouts" },
  };
}
