import type { Measurement, MeasurementUnit } from "@/types/gymos";
import { convert } from "@/services/forge/load";
import { dateFromKey, dateKeyFromTimestamp, toDateKey } from "@/utils/date";

export function isMeasurementDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && toDateKey(dateFromKey(value)) === value;
}

/** The day measured, which can differ from the day the entry was created. */
export function measurementDateKey(reading: Measurement): string | null {
  return isMeasurementDate(reading.date) ? reading.date : dateKeyFromTimestamp(reading.timestamp);
}

export function measurementTime(reading: Measurement): number {
  const key = measurementDateKey(reading);
  return key ? dateFromKey(key).getTime() : 0;
}

/** Oldest measurement day first; creation time breaks ties within a day. */
export function compareMeasurements(a: Measurement, b: Measurement): number {
  return measurementTime(a) - measurementTime(b) || a.timestamp.localeCompare(b.timestamp);
}

/** Never compare incompatible units or silently relabel a reading. */
export function measurementValueIn(reading: Measurement, unit: MeasurementUnit): number | null {
  if (!Number.isFinite(reading.value)) return null;
  if (reading.unit === unit) return reading.value;
  if ((reading.unit === "kg" || reading.unit === "lb") && (unit === "kg" || unit === "lb")) {
    return convert(reading.value, reading.unit, unit);
  }
  if (reading.unit === "in" && unit === "cm") return reading.value * 2.54;
  if (reading.unit === "cm" && unit === "in") return reading.value / 2.54;
  return null;
}
