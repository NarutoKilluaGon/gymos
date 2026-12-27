import { appendEvent } from "@/storage/events";
import {
  getAllDailyActivities,
  getDailyActivity,
  readDailyActivityUnlocked,
  withDailyLock,
  writeDailyActivityUnlocked,
} from "@/storage/daily";
import type { WaterEntry } from "@/types/gymos";
import { addDaysToKey, getTodayKey } from "@/utils/date";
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
  const removed = await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(getTodayKey());
    if (!Array.isArray(activity.water) || activity.water.length === 0) {
      return null;
    }

    const popped = activity.water.pop() ?? null;
    await writeDailyActivityUnlocked(activity);
    return popped;
  });

  if (removed) {
    await appendEvent("water.removed", { amountMl: removed.amountMl });
  }
  return removed;
}

/** Remove a specific water entry by id from a given day key. */
export async function removeWaterEntry(
  dayKey: string,
  entryId: string,
): Promise<boolean> {
  const removed = await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(dayKey);
    if (!Array.isArray(activity.water)) return null;

    const found = activity.water.find((e) => e.id === entryId) ?? null;
    if (!found) return null;

    activity.water = activity.water.filter((e) => e.id !== entryId);
    await writeDailyActivityUnlocked(activity);
    return found;
  });

  if (removed) {
    await appendEvent("water.removed", { amountMl: removed.amountMl });
    return true;
  }
  return false;
}

export async function getTodayWaterEntries(): Promise<WaterEntry[]> {
  const activity = await getDailyActivity(getTodayKey());
  return Array.isArray(activity.water) ? [...activity.water] : [];
}

/** Daily hydration totals (ml) for the trailing `days` window ending today. */
export async function getWaterHistoryTotals(
  days = 7,
): Promise<{ dateKey: string; totalMl: number }[]> {
  const all = await getAllDailyActivities();
  const today = getTodayKey();
  const out: { dateKey: string; totalMl: number }[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const key = addDaysToKey(today, -i);
    const list = Array.isArray(all[key]?.water) ? all[key]!.water : [];
    const totalMl = list.reduce((sum, entry) => sum + (entry.amountMl ?? 0), 0);
    out.push({ dateKey: key, totalMl });
  }
  return out;
}
