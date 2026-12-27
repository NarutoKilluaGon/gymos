import { addDaysToKey } from "@/utils/date";
import type { CompassDataContext, Finding } from "../types";

export function checkPriorityMuscleAudit(ctx: CompassDataContext): Finding | null {
  const star = ctx.northStar?.title?.trim().toLowerCase();
  if (!star) return null;

  const muscleHints = ["chest", "back", "shoulder", "arm", "bicep", "tricep", "leg", "quad", "glute", "hamstring", "core"];
  const matched = muscleHints.find((m) => star.includes(m));
  if (!matched) return null;

  const cutoff = addDaysToKey(ctx.today, -28);
  const recent = ctx.sessions.filter((s) => Boolean(s.endedAt) && s.date && s.date >= cutoff);
  if (recent.length < 4) return null;

  let prioritySets = 0;
  let totalSets = 0;
  for (const s of recent) {
    for (const ex of s.exercises) {
      const done = ex.sets.filter((st) => st.completed && !st.warmup).length;
      totalSets += done;
      if (ex.name.toLowerCase().includes(matched)) {
        prioritySets += done;
      }
    }
  }

  if (totalSets < 12) return null;
  const sharePct = Math.round((prioritySets / totalSets) * 100);
  if (sharePct >= 15) return null;

  return {
    id: `priority-muscle-audit:${matched}:${ctx.today}`,
    ruleId: "priority-muscle-audit",
    subject: matched,
    module: "forge",
    sentence: `Your goal mentions ${matched}, which made up ${sharePct}% of logged sets in the last 4 weeks.`,
    evidence: `n = ${prioritySets}/${totalSets} work sets across ${recent.length} sessions, last 28 days`,
    importance: 0.72,
    confidence: Math.min(1, recent.length / 8),
    window: { from: cutoff, to: ctx.today },
    action: { label: "Review Plan", route: "/workouts" },
  };
}
