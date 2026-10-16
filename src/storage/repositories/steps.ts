import { appendEvent } from "@/storage/events";
import {
  getStorage,
  setStorage,
} from "@/storage/storage";
import { getTodayKey } from "@/utils/date";

const STEPS_KEY = "@gymos/steps";

type StepsStore = Record<string, number>; // dateKey -> step count

export async function getTodaySteps(): Promise<number> {
  const all = (await getStorage<StepsStore>(STEPS_KEY)) ?? {};
  return all[getTodayKey()] ?? 0;
}

export async function setTodaySteps(
  count: number,
  source: "pedometer" | "manual" = "pedometer",
): Promise<void> {
  const all = (await getStorage<StepsStore>(STEPS_KEY)) ?? {};
  const clamped = Math.max(0, Math.floor(count));
  all[getTodayKey()] = clamped;
  await setStorage(STEPS_KEY, all);

  await appendEvent("steps.recorded", {
    date: getTodayKey(),
    count: clamped,
    source,
  });
}

export async function addSteps(
  delta: number,
  source: "pedometer" | "manual" = "pedometer",
): Promise<number> {
  if (delta === 0) return getTodaySteps();
  const current = await getTodaySteps();
  const next = Math.max(0, current + delta);
  await setTodaySteps(next, source);
  return next;
}

export async function getStepsForDate(dateKey: string): Promise<number> {
  const all = (await getStorage<StepsStore>(STEPS_KEY)) ?? {};
  return all[dateKey] ?? 0;
}

export async function getAllSteps(): Promise<Record<string, number>> {
  return (await getStorage<StepsStore>(STEPS_KEY)) ?? {};
}