import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkWeightWaistPace(ctx: CompassDataContext): Finding | null {
  // Check weight measurements first, then waist
  const candidateTypes: { type: "weight" | "waist"; name: string; unit: string }[] = [
    { type: "weight", name: "Weight", unit: ctx.weightUnit },
    { type: "waist", name: "Waist", unit: ctx.lengthUnit },
  ];

  for (const candidate of candidateTypes) {
    const list = ctx.measurements
      .filter((m) => m.type === candidate.type && m.value && m.value > 0)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    if (list.length < COMPASS_CONSTANTS.WEIGHT_PACE_MIN_MEASUREMENTS) continue;

    const first = list[0];
    const last = list[list.length - 1];
    const firstMs = new Date(first.timestamp).getTime();
    const lastMs = new Date(last.timestamp).getTime();
    const spanDays = (lastMs - firstMs) / 86_400_000;

    if (spanDays < COMPASS_CONSTANTS.WEIGHT_PACE_MIN_DAYS) continue;

    const diff = last.value - first.value;
    const weeks = spanDays / 7;
    const pacePerWeek = diff / weeks;

    const paceAbs = Math.abs(pacePerWeek).toFixed(1);
    const direction = pacePerWeek >= 0 ? "+" : "-";
    const paceStr = `${direction}${paceAbs} ${candidate.unit}`;

    const sentence = `${candidate.name} changed at ${paceStr} per week over the last 4 weeks toward your goal.`;
    const evidence = `n = ${list.length} measurements, last ${Math.round(spanDays)} days`;

    return {
      id: `weight-waist-pace:${candidate.type}:${ctx.today}`,
      ruleId: "weight-waist-pace",
      subject: candidate.type,
      module: "body",
      sentence,
      evidence,
      importance: 0.8,
      confidence: Math.min(1, list.length / 8),
      window: {
        from: first.timestamp.slice(0, 10),
        to: last.timestamp.slice(0, 10),
      },
    };
  }

  return null;
}
