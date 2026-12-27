import { getAllDailyActivities, readAllDailyActivitiesUnlocked, readDailyActivityUnlocked, withDailyLock, writeDailyActivityUnlocked } from "@/storage/daily";
import { appendEvent } from "@/storage/events";
import type {
  Measurement,
  MeasurementSide,
  MeasurementType,
  MeasurementUnit,
} from "@/types/gymos";
import { getTodayKey } from "@/utils/date";
import { createId } from "@/utils/id";
import { compareMeasurements, isMeasurementDate, measurementDateKey } from "@/services/measurement-values";

export function normalizeMeasurement(raw: unknown): Measurement | null {
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;
  if (
    typeof m.id !== "string" ||
    typeof m.type !== "string" ||
    typeof m.value !== "number" ||
    typeof m.unit !== "string"
  ) {
    return null;
  }
  const timestamp = typeof m.timestamp === "string" ? m.timestamp : new Date().toISOString();
  const side =
    m.side === "left" || m.side === "right" || m.side === "bilateral"
      ? (m.side as MeasurementSide)
      : undefined;

  return {
    id: m.id,
    type: m.type as MeasurementType,
    value: m.value,
    unit: m.unit as MeasurementUnit,
    timestamp,
    ...(isMeasurementDate(m.date) ? { date: m.date } : {}),
    ...(side ? { side } : {}),
  };
}

export async function addMeasurement(
  typeOrObj:
    | MeasurementType
    | {
        type: MeasurementType;
        value: number;
        unit: MeasurementUnit;
        side?: MeasurementSide;
        date?: string;
      },
  valueArg?: number,
  unitArg?: MeasurementUnit,
  sideArg?: MeasurementSide,
): Promise<Measurement> {
  const isObj = typeof typeOrObj === "object" && typeOrObj !== null;
  const type = isObj ? typeOrObj.type : typeOrObj;
  const value = isObj ? typeOrObj.value : valueArg!;
  const unit = isObj ? typeOrObj.unit : unitArg!;
  const side = isObj ? typeOrObj.side : sideArg;
  const date = isObj && typeOrObj.date ? typeOrObj.date : getTodayKey();
  if (!isMeasurementDate(date)) throw new Error("Invalid measurement date");

  const saved = await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(date);

    const measurement: Measurement = {
      id: createId(),
      type,
      value,
      unit,
      timestamp: new Date().toISOString(),
      date,
      ...(side ? { side } : {}),
    };

    if (!Array.isArray(activity.measurements)) {
      activity.measurements = [];
    }

    activity.measurements.push(measurement);

    await writeDailyActivityUnlocked(activity);

    return measurement;
  });

  if (type === "weight") {
    await appendEvent("weight.logged", {
      weight: value,
      unit,
      measurementId: saved.id,
    });
  } else {
    await appendEvent("measurement.logged", {
      measurementId: saved.id,
      type,
      value,
      unit,
    });
  }

  return saved;
}

/**
 * Replace one day's weight reading with `value`: one atomic transaction, so a
 * day never holds two readings. Everything (find that day's weight readings,
 * drop them, add the new one) happens under the daily lock and lands in a
 * single write — concurrent calls serialize, and a failed write leaves the
 * previous reading untouched instead of deleting it. Readings of other
 * types and other days are not touched. Any duplicate weight readings
 * already stored for that day are collapsed into the one replacement.
 */
export async function replaceWeightOn(
  dateKey: string,
  value: number,
  unit: MeasurementUnit,
): Promise<Measurement> {
  if (!isMeasurementDate(dateKey)) throw new Error("Invalid measurement date");
  const { saved, removedIds } = await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(dateKey);
    const existing = Array.isArray(activity.measurements)
      ? activity.measurements
      : [];
    const isWeight = (m: Measurement | null | undefined): m is Measurement =>
      m != null && typeof m === "object" && m.type === "weight";

    const measurement: Measurement = {
      id: createId(),
      type: "weight",
      value,
      unit,
      timestamp: new Date().toISOString(),
      date: dateKey,
    };

    activity.measurements = [
      ...existing.filter((m) => !isWeight(m)),
      measurement,
    ];

    await writeDailyActivityUnlocked(activity);

    return {
      saved: measurement,
      removedIds: existing.filter(isWeight).map((m) => m.id),
    };
  });

  for (const measurementId of removedIds) {
    await appendEvent("measurement.deleted", { measurementId });
  }

  await appendEvent("weight.logged", {
    weight: value,
    unit,
    measurementId: saved.id,
  });

  return saved;
}

/** Replace today's weight reading (the common case). */
export async function replaceTodayWeight(
  value: number,
  unit: MeasurementUnit,
): Promise<Measurement> {
  return replaceWeightOn(getTodayKey(), value, unit);
}

/**
 * The single entry point every screen writes measurements through.
 *
 * Weight is *replaced* for the day it belongs to, so one day never holds
 * two weight readings no matter which screen logged it (Home, the body
 * sheet, Nourish or Compass). Every other measurement type is appended —
 * history is never deleted to make a new reading win.
 */
export async function recordMeasurement(input: {
  type: MeasurementType;
  value: number;
  unit: MeasurementUnit;
  side?: MeasurementSide;
  date?: string;
}): Promise<Measurement> {
  const dateKey = input.date ?? getTodayKey();

  if (input.type === "weight") {
    return replaceWeightOn(dateKey, input.value, input.unit);
  }

  return addMeasurement({
    type: input.type,
    value: input.value,
    unit: input.unit,
    ...(input.side ? { side: input.side } : {}),
    date: dateKey,
  });
}

export async function getMeasurements(
  type?: MeasurementType,
): Promise<Measurement[]> {
  const data = await getAllDailyActivities();

  const stored = Object.entries(data).flatMap(([date, activity]) =>
    Array.isArray(activity.measurements)
      ? activity.measurements.map((raw) => ({ raw, date })) : [],
  );

  const found: { measurement: Measurement; index: number }[] = [];

  stored.forEach(({ raw, date }, index) => {
    const measurement = normalizeMeasurement(raw);
    // Recover the effective date of old backdated entries without rewriting storage.
    if (measurement && !measurement.date && isMeasurementDate(date)) measurement.date = date;

    if (
      measurement !== null &&
      (type === undefined || measurement.type === type)
    ) {
      found.push({ measurement, index });
    }
  });

  // Newest first. Two readings written in the same millisecond (two saves in
  // one tap, a fast log screen) tie on the timestamp — the one stored later
  // is the newer reading, so insertion order breaks the tie instead of
  // leaving "latest" up to the engine's sort.
  return found
    .sort((a, b) => {
      const byTime = compareMeasurements(b.measurement, a.measurement);

      return byTime !== 0 ? byTime : b.index - a.index;
    })
    .map((entry) => entry.measurement);
}

export async function getLatestMeasurement(
  type: MeasurementType,
): Promise<Measurement | undefined> {
  const measurements = await getMeasurements(type);

  return measurements[0];
}

export async function deleteMeasurement(
  measurementId: string,
): Promise<void> {
  const deleted = await withDailyLock(async () => {
    const data = await readAllDailyActivitiesUnlocked();

    for (const activity of Object.values(data)) {
      if (!Array.isArray(activity.measurements)) {
        continue;
      }

      if (!activity.measurements.some((m) => m.id === measurementId)) {
        continue;
      }

      activity.measurements = activity.measurements.filter(
        (measurement) => measurement.id !== measurementId,
      );

      await writeDailyActivityUnlocked(activity);
      return true;
    }

    return false;
  });

  if (deleted) {
    await appendEvent("measurement.deleted", { measurementId });
  }
}

/** Restore a previously deleted measurement. */
export async function restoreMeasurement(
  measurement: Measurement,
): Promise<void> {
  await withDailyLock(async () => {
    const date = measurementDateKey(measurement);
    if (!date) throw new Error("Invalid measurement date");
    const activity = await readDailyActivityUnlocked(date);
    if (!Array.isArray(activity.measurements)) {
      activity.measurements = [];
    }
    if (!activity.measurements.some((m) => m.id === measurement.id)) {
      activity.measurements.push(measurement);
      await writeDailyActivityUnlocked(activity);
    }
  });
}

export async function getMeasurementHistory(
  type: MeasurementType,
): Promise<Measurement[]> {
  const measurements = await getMeasurements(type);

  return [...measurements].reverse();
}
