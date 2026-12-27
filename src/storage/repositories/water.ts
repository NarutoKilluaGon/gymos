import { appendEvent } from "@/storage/events";
import {
  getDailyActivity,
  readDailyActivityUnlocked,
  withDailyLock,
  writeDailyActivityUnlocked,
} from "@/storage/daily";
import type { WaterEntry } from "@/types/gymos";
import { getTodayKey } from "@/utils/date";
import { createId } from "@/utils/id";

export async function addWater(
  amountMl: number,
): Promise<WaterEntry> {
  const saved = await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(
      getTodayKey(),
    );

    const entry: WaterEntry = {
      id: createId(),
      amountMl,
      timestamp: new Date().toISOString(),
    };

    // A malformed stored record may lack the array; treat it as empty
    // so the write persists a valid array with this entry included.
    if (!Array.isArray(activity.water)) {
      activity.water = [];
    }

    activity.water.push(entry);

    await writeDailyActivityUnlocked(activity);

    return entry;
  });

  await appendEvent("water.logged", { amountMl });

  return saved;
}

export async function getTodayWater(): Promise<number> {
  const activity = await getDailyActivity(getTodayKey());

  // Reads never repair storage: a malformed array just reads as empty.
  const water = Array.isArray(activity.water)
    ? activity.water
    : [];

  return water.reduce(
    (total, entry) => total + entry.amountMl,
    0,
  );
}

/**
 * Undo the most recent water entry logged today (prevents misclick frustration).
 * Returns the removed entry, or null if nothing was logged today.
 */
export async function removeLastWaterToday(): Promise<WaterEntry | null> {
  return withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(getTodayKey());
    if (!Array.isArray(activity.water) || activity.water.length === 0) {
      return null;
    }

    const removed = activity.water.pop() ?? null;
    await writeDailyActivityUnlocked(activity);
    return removed;
  });
}

/** Remove a specific water entry by id from a given day key. */
export async function removeWaterEntry(
  dayKey: string,
  entryId: string,
): Promise<boolean> {
  return withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(dayKey);
    if (!Array.isArray(activity.water)) return false;

    const before = activity.water.length;
    activity.water = activity.water.filter((e) => e.id !== entryId);
    if (activity.water.length === before) return false;

    await writeDailyActivityUnlocked(activity);
    return true;
  });
}

export async function getTodayWaterEntries(): Promise<WaterEntry[]> {
  const activity = await getDailyActivity(getTodayKey());
  return Array.isArray(activity.water) ? [...activity.water] : [];
}
