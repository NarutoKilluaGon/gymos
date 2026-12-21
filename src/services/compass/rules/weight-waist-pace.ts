import { daysBetweenKeys } from "@/utils/date";
import { compareMeasurements, measurementDateKey, measurementValueIn } from "@/services/measurement-values";
import type { MeasurementUnit } from "@/types/gymos";
import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

type GoalDirection = "down" | "up" | "maintain";

/**
 * The goal this reading actually belongs to, or null when the North Star
 * tracks something else (a lift, a different measurement) — in that case a
 * pace has no direction to be "toward".
 */
function goalDirectionFor(
  ctx: CompassDataContext,
  metric: "weight" | "waist",
): GoalDirection | null {
  const northStar = ctx.northStar;

  if (!northStar || northStar.metric !== metric) return null;

  if (northStar.direction) return northStar.direction;

  // Goals saved before `direction` existed carry only the legacy label.
  if (northStar.goalType === "loseWeight") return "down";
  if (northStar.goalType === "maintainWeight") return "maintain";

  return "up";
}

/**
 * Where the pace sits relative to the goal. `null` means the sentence
 * makes no claim about the goal at all, which is the only honest option
 * when there is no matching goal or no measurable direction.
 */
function goalClause(
  pacePerWeek: number,
  direction: GoalDirection | null,
): string {
  if (direction === null) return "";

  if (direction === "maintain") {
    // A maintain goal holds a band; treat a small weekly drift as holding.
    return Math.abs(pacePerWeek) <= 0.5
      ? " holding near your target."
      : " moving away from your target.";
  }

  const movingToward =
    direction === "down" ? pacePerWeek < 0 : pacePerWeek > 0;

  return movingToward
    ? " toward your goal."
    : " moving away from your target.";
}

export function checkWeightWaistPace(ctx: CompassDataContext): Finding | null {
  // Check weight measurements first, then waist
  const candidateTypes: { type: "weight" | "waist"; name: string; unit: MeasurementUnit }[] = [
    { type: "weight", name: "Weight", unit: ctx.weightUnit },
    { type: "waist", name: "Waist", unit: ctx.lengthUnit },
  ];

  for (const candidate of candidateTypes) {
    const list = ctx.measurements
      .filter((m) => m.type === candidate.type && m.value > 0 && measurementDateKey(m) !== null && measurementValueIn(m, candidate.unit) !== null)
      .sort(compareMeasurements);

    if (list.length < COMPASS_CONSTANTS.WEIGHT_PACE_MIN_MEASUREMENTS) continue;

    const first = list[0];
    const last = list[list.length - 1];
    const from = measurementDateKey(first)!;
    const to = measurementDateKey(last)!;
    const spanDays = daysBetweenKeys(from, to);

    if (spanDays < COMPASS_CONSTANTS.WEIGHT_PACE_MIN_DAYS) continue;

    const diff = measurementValueIn(last, candidate.unit)! - measurementValueIn(first, candidate.unit)!;
    const weeks = spanDays / 7;
    const pacePerWeek = diff / weeks;

    const paceAbs = Math.abs(pacePerWeek).toFixed(1);
    const direction = pacePerWeek >= 0 ? "+" : "-";
    const paceStr = `${direction}${paceAbs} ${candidate.unit}`;
    const clause = goalClause(
      pacePerWeek,
      goalDirectionFor(ctx, candidate.type),
    );

    const base = `${candidate.name} changed at ${paceStr} per week over the last ${Math.round(weeks)} weeks`;
    const sentence = clause ? `${base}${clause}` : `${base}.`;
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
      window: { from, to },
    };
  }

  return null;
}
