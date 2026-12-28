import { compareMeasurements, measurementValueIn } from "@/services/measurement-values";
import type { Measurement, NorthStar } from "@/types/gymos";

/** Read a goal in its own unit; missing or incompatible readings stay missing. */
export function northStarProgress(goal: NorthStar | null | undefined, measurements: readonly Measurement[]) {
  if (!goal?.metric || !goal.unit || goal.targetValue === undefined) return null;
  const readings = measurements.filter((m) => m.type === goal.metric)
    .slice().sort(compareMeasurements);
  const latest = readings.at(-1);
  const current = latest ? measurementValueIn(latest, goal.unit) : null;
  if (current === null) return null;
  const start = goal.baseline ?? (readings[0] ? measurementValueIn(readings[0], goal.unit) : null);
  const direction = start === null || start === goal.targetValue
    ? goal.direction === "up" ? 1 : -1
    : Math.sign(goal.targetValue - start);
  const remaining = Math.max(0, (goal.targetValue - current) * direction);
  return {
    current,
    target: goal.targetValue,
    unit: goal.unit,
    remaining,
    headline: `${current.toFixed(1)} to ${goal.targetValue} ${goal.unit}`,
    detail: remaining > 0 ? `${remaining.toFixed(1)} ${goal.unit} to go.` : "At your target.",
  };
}
