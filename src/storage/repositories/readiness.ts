import { appendEvent } from "@/storage/events";
import { getStorage, setStorage } from "@/storage/storage";
import { getTodayKey } from "@/utils/date";

const READINESS_KEY = "gymos.readiness.v1";

export type ReadinessLevel = "low" | "steady" | "charged";
export type ReadinessTag = "sleep" | "stress" | "soreness" | "rested" | "fueled";

export type ReadinessEntry = {
  dateKey: string;
  level: ReadinessLevel;
  tag?: ReadinessTag;
  updatedAt: string;
};

export async function getAllReadiness(): Promise<Record<string, ReadinessEntry>> {
  const raw = await getStorage<Record<string, ReadinessEntry>>(READINESS_KEY);
  return raw && typeof raw === "object" ? raw : {};
}

export async function getReadiness(
  dateKey = getTodayKey(),
): Promise<ReadinessEntry | null> {
  const all = await getAllReadiness();
  return all[dateKey] ?? null;
}

export async function setReadiness(
  level: ReadinessLevel,
  options?: { dateKey?: string; tag?: ReadinessTag },
): Promise<ReadinessEntry> {
  const dateKey = options?.dateKey ?? getTodayKey();
  const all = await getAllReadiness();
  const entry: ReadinessEntry = {
    dateKey,
    level,
    ...(options?.tag ? { tag: options.tag } : {}),
    updatedAt: new Date().toISOString(),
  };
  all[dateKey] = entry;
  await setStorage(READINESS_KEY, all);
  await appendEvent("readiness.logged", {
    date: dateKey,
    level,
    ...(options?.tag ? { tag: options.tag } : {}),
  });
  return entry;
}
