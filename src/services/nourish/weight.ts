import type { Measurement } from "@/types/gymos";
import { isMeasurementDate, measurementDateKey } from "@/services/measurement-values";
import { daysBetweenKeys } from "@/utils/date";

const KG_PER_LB = 0.45359237;

export type WeightUnit = "kg" | "lb";

export type WeightPoint = {
  /** Local "YYYY-MM-DD". */
  key: string;
  kg: number;
  /** Measurement id of the reading that represents this day. */
  id: string;
};

export function toKg(value: number, unit: WeightUnit): number {
  return unit === "lb" ? value * KG_PER_LB : value;
}

export function fromKg(kg: number, unit: WeightUnit): number {
  return unit === "lb" ? kg / KG_PER_LB : kg;
}

/** "72.4 kg" / "159.6 lb" */
export function formatWeight(kg: number, unit: WeightUnit): string {
  return `${Math.round(fromKg(kg, unit) * 10) / 10} ${unit}`;
}

/**
 * One point per local day (the last reading of the day), oldest first,
 * always in kg regardless of the unit each reading was saved in.
 */
export function weightPoints(
  measurements: readonly Measurement[],
): WeightPoint[] {
  const byDay = new Map<string, { at: number; point: WeightPoint }>();

  for (const measurement of measurements) {
    if (measurement.type !== "weight") continue;
    if (!Number.isFinite(measurement.value) || measurement.value <= 0) continue;

    const key = measurementDateKey(measurement);

    if (!key) continue;

    const at = new Date(measurement.timestamp).getTime();
    const kg = toKg(
      measurement.value,
      measurement.unit === "lb" ? "lb" : "kg",
    );
    const existing = byDay.get(key);

    if (!existing || at >= existing.at) {
      byDay.set(key, { at, point: { key, kg, id: measurement.id } });
    }
  }

  return [...byDay.values()]
    .map((entry) => entry.point)
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function weightChange(
  points: readonly WeightPoint[],
): { deltaKg: number; sinceKey: string } | null {
  const first = points[0];
  const last = points[points.length - 1];

  if (!first || !last || points.length < 2) return null;

  return { deltaKg: last.kg - first.kg, sinceKey: first.key };
}

/**
 * Descriptive trend, not a calorie prescription. Use the median of pairwise
 * slopes so one unusual reading does not control the result.
 * Product evidence gate: 6 distinct days spanning 14 calendar days, within
 * the last 28 days, with a reading in the last 7 days. Not a clinical threshold.
 */
export function weeklySlope(
  points: readonly WeightPoint[],
  todayKey: string,
): number | null {
  if (!isMeasurementDate(todayKey)) return null;
  const byDay = new Map<string, WeightPoint>();
  for (const point of points) {
    if (!isMeasurementDate(point.key) || !Number.isFinite(point.kg) || point.kg <= 0) continue;
    const age = daysBetweenKeys(point.key, todayKey);
    if (age >= 0 && age < 28) byDay.set(point.key, point);
  }
  const recent = [...byDay.values()].sort((a, b) => a.key.localeCompare(b.key));
  if (recent.length < 6) return null;
  const first = recent[0]!;
  const last = recent[recent.length - 1]!;
  if (daysBetweenKeys(first.key, last.key) < 13 || daysBetweenKeys(last.key, todayKey) >= 7) return null;

  const slopes: number[] = [];
  for (let i = 0; i < recent.length; i++) {
    for (let j = i + 1; j < recent.length; j++) {
      slopes.push(((recent[j]!.kg - recent[i]!.kg) / daysBetweenKeys(recent[i]!.key, recent[j]!.key)) * 7);
    }
  }
  slopes.sort((a, b) => a - b);
  const mid = Math.floor(slopes.length / 2);
  return slopes.length % 2 ? slopes[mid]! : (slopes[mid - 1]! + slopes[mid]!) / 2;
}
