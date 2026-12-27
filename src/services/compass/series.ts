import { compareMeasurements, measurementDateKey } from "@/services/measurement-values";
import { fromKg, sessionVolumeKg } from "@/services/forge/load";
import type { Measurement, MeasurementType, WorkoutSession } from "@/types/gymos";
import {
  addDaysToKey,
  dateFromKey,
  dateKeyFromTimestamp,
  toDateKey,
} from "@/utils/date";
import type { CompassPeriod } from "./types";

/**
 * Chart-ready series for Compass.
 *
 * These are plain functions (no storage, no React) so the numbers the
 * screen draws can be tested directly — the old inline chart maths could
 * not be, which is how the Volume chart shipped reading a field
 * (`volumeKg`) that does not exist on a session and drawing a flat zero.
 */

export type CompassSeriesPoint = {
  date: string;
  value: number;
  /** Unit the reading was stored in, so a display unit can convert it. */
  unit?: string;
};

/** First local day key inside the period, or null for all time. */
export function periodStartKey(
  today: string,
  period: CompassPeriod,
): string | null {
  if (period === "all") return null;

  const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;

  return addDaysToKey(today, -(days - 1));
}

/**
 * Keep only the points inside the selected period. Chart handlers used to
 * ignore the period selector entirely, so a 7D table could open a chart of
 * every reading ever recorded.
 */
export function withinPeriod(
  points: readonly CompassSeriesPoint[],
  today: string,
  period: CompassPeriod,
): CompassSeriesPoint[] {
  const cutoff = periodStartKey(today, period);

  return cutoff === null ? points.slice() : points.filter((p) => p.date >= cutoff);
}

/** Monday of the ISO week containing `key`. */
export function startOfISOWeekKey(key: string): string {
  const date = dateFromKey(key);
  const weekday = date.getDay();
  const isoWeekday = weekday === 0 ? 7 : weekday;

  date.setDate(date.getDate() - (isoWeekday - 1));

  return toDateKey(date);
}

function sessionDateKey(session: WorkoutSession): string | null {
  if (session.date) return session.date;
  if (session.startedAt) return dateKeyFromTimestamp(session.startedAt);
  return null;
}

/** Finished sessions grouped by the Monday of their week, ascending. */
function sessionsByWeek(
  sessions: readonly WorkoutSession[],
  today: string,
  period: CompassPeriod,
): Map<string, WorkoutSession[]> {
  const cutoff = periodStartKey(today, period);
  const byWeek = new Map<string, WorkoutSession[]>();

  for (const session of sessions) {
    if (!session.endedAt) continue;

    const key = sessionDateKey(session);
    if (key === null) continue;
    // A session logged "later today" (or with a bad clock) must not push
    // the window forward.
    if (key > today) continue;
    if (cutoff !== null && key < cutoff) continue;

    const week = startOfISOWeekKey(key);
    const list = byWeek.get(week);

    if (list) {
      list.push(session);
    } else {
      byWeek.set(week, [session]);
    }
  }

  return byWeek;
}

/** Sessions completed per week, one point per week with training. */
export function weeklySessionPoints(
  sessions: readonly WorkoutSession[],
  today: string,
  period: CompassPeriod,
): CompassSeriesPoint[] {
  return [...sessionsByWeek(sessions, today, period)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, list]) => ({ date: week, value: list.length }));
}

/** Total training volume per week, in the user's weight unit. */
export function weeklyVolumePoints(
  sessions: readonly WorkoutSession[],
  today: string,
  period: CompassPeriod,
  weightUnit: "kg" | "lb",
): CompassSeriesPoint[] {
  return [...sessionsByWeek(sessions, today, period)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, list]) => {
      const totalKg = list.reduce((sum, s) => sum + sessionVolumeKg(s), 0);

      return { date: week, value: Math.round(fromKg(totalKg, weightUnit)) };
    });
}

/**
 * Every reading of one measurement type, oldest first. Dates are local day
 * keys so the axis matches the rest of the app instead of shifting a day
 * for users away from UTC.
 */
export function measurementPoints(
  measurements: readonly Measurement[],
  type: MeasurementType,
): CompassSeriesPoint[] {
  return measurements
    .filter((m) => m.type === type && Number.isFinite(m.value) && measurementDateKey(m) !== null)
    .slice()
    .sort(compareMeasurements)
    .map((m) => ({
      date: measurementDateKey(m)!,
      value: m.value,
      unit: m.unit,
    }));
}
