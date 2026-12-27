import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import type { CompassDataContext, Finding } from "../types";

export function checkPhasePacing(ctx: CompassDataContext): Finding | null {
  const createdPhases = ctx.events
    .filter((ev) => ev.type === "phase.created" && ev.payload?.phaseId)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  if (createdPhases.length === 0) return null;

  const endedIds = new Set(
    ctx.events
      .filter((ev) => ev.type === "phase.ended" && ev.payload?.phaseId)
      .map((ev) => String(ev.payload.phaseId)),
  );

  const active = createdPhases.find((ev) => !endedIds.has(String(ev.payload.phaseId)));
  if (!active) return null;

  const startDate = String(active.payload.startDate ?? dateKeyFromTimestamp(active.timestamp) ?? ctx.today);
  const endDate = String(active.payload.endDate ?? addDaysToKey(startDate, 56));
  const title = String(active.payload.title ?? "Active block");
  const domain = active.payload.domain === "nourish" ? "nourish" : "forge";

  const totalDays = Math.max(
    1,
    Math.round((new Date(`${endDate}T00:00:00`).getTime() - new Date(`${startDate}T00:00:00`).getTime()) / 86_400_000),
  );
  const elapsedDays = Math.max(
    0,
    Math.round((new Date(`${ctx.today}T00:00:00`).getTime() - new Date(`${startDate}T00:00:00`).getTime()) / 86_400_000),
  );

  if (elapsedDays < 5) return null;

  const daysLeft = Math.max(0, totalDays - elapsedDays);
  const pct = Math.min(100, Math.round((elapsedDays / totalDays) * 100));

  return {
    id: `phase-pacing:${String(active.payload.phaseId)}:${ctx.today}`,
    ruleId: "phase-pacing",
    subject: String(active.payload.phaseId),
    module: domain,
    sentence:
      daysLeft === 0
        ? `"${title}" reached its planned end date (${totalDays} days).`
        : `"${title}" is ${pct}% through (${daysLeft} days remaining).`,
    evidence: `n = ${elapsedDays} of ${totalDays} planned days (${startDate} to ${endDate})`,
    importance: daysLeft <= 7 ? 0.78 : 0.45,
    confidence: 0.9,
    window: { from: startDate, to: ctx.today },
    action: {
      label: domain === "forge" ? "Open Forge" : "Open Nourish",
      route: domain === "forge" ? "/workouts" : "/nutrition",
    },
  };
}
