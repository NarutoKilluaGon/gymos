import { appendEvent } from "@/storage/events";
import { createMutex } from "@/storage/mutex";
import {
  getStorage,
  setStorage,
} from "@/storage/storage";
import { getTodayKey } from "@/utils/date";

const STEPS_KEY = "@gymos/steps";

type StepsStore = Record<string, number>; // dateKey -> step count

/**
 * The pedometer flushes deltas while the Move screen and a manual entry can
 * write at the same time. Without a lock the two read-modify-write cycles
 * snapshot the same store and one day's count is lost
 * (`docs/storage.md` §1.3). Leaf lock — never acquires another mutex.
 */
const stepsMutex = createMutex();

/** Overwrite one day's count (manual entry or a corrected reading). */
export async function setStepsForDate(
  dateKey: string,
  count: number,
  source: "pedometer" | "manual" = "manual",
): Promise<number> {
  const clamped = Math.max(0, Math.floor(count));

  await stepsMutex.runExclusive(async () => {
    const all = (await getStorage<StepsStore>(STEPS_KEY)) ?? {};

    await setStorage(STEPS_KEY, { ...all, [dateKey]: clamped });
  });

  await appendEvent("steps.recorded", {
    date: dateKey,
    count: clamped,
    source,
  });

  return clamped;
}

export async function getTodaySteps(): Promise<number> {
  const all = (await getStorage<StepsStore>(STEPS_KEY)) ?? {};
  return all[getTodayKey()] ?? 0;
}

export async function setTodaySteps(
  count: number,
  source: "pedometer" | "manual" = "pedometer",
): Promise<void> {
  await setStepsForDate(getTodayKey(), count, source);
}

export async function addSteps(
  delta: number,
  source: "pedometer" | "manual" = "pedometer",
): Promise<number> {
  if (delta === 0) return getTodaySteps();

  const dateKey = getTodayKey();

  const next = await stepsMutex.runExclusive(async () => {
    const all = (await getStorage<StepsStore>(STEPS_KEY)) ?? {};
    const nextCount = Math.max(0, (all[dateKey] ?? 0) + delta);

    await setStorage(STEPS_KEY, { ...all, [dateKey]: nextCount });

    return nextCount;
  });

  await appendEvent("steps.recorded", {
    date: dateKey,
    count: next,
    source,
  });

  return next;
}

export async function getStepsForDate(dateKey: string): Promise<number> {
  const all = (await getStorage<StepsStore>(STEPS_KEY)) ?? {};
  return all[dateKey] ?? 0;
}

export async function getAllSteps(): Promise<Record<string, number>> {
  return (await getStorage<StepsStore>(STEPS_KEY)) ?? {};
}
