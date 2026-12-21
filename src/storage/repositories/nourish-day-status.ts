import { createMutex } from "@/storage/mutex";
import { getStorage, setStorage } from "@/storage/storage";
import type { DiaryDayMeta, DiaryDayStatus } from "@/types/nourish";

const DAY_STATUS_KEY = "@gymos/nourish-day-status";
const dayStatusMutex = createMutex();

export type DayStatusMap = Record<string, DiaryDayMeta>;

function isValidStatus(value: unknown): value is DiaryDayStatus {
  return value === "unlogged" || value === "partial" || value === "complete";
}

function cleanMap(raw: unknown): DayStatusMap {
  if (typeof raw !== "object" || raw === null) return {};
  const out: DayStatusMap = {};
  for (const [dateKey, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    if (typeof entry !== "object" || entry === null) continue;
    const meta = entry as Partial<DiaryDayMeta>;
    if (!isValidStatus(meta.status) || typeof meta.updatedAt !== "string") continue;
    out[dateKey] = {
      status: meta.status,
      updatedAt: meta.updatedAt,
      ...(typeof meta.confirmedAt === "string" ? { confirmedAt: meta.confirmedAt } : {}),
    };
  }
  return out;
}

/** Resolve a day's explicit status. Never infers completion from calories/time/meal count. */
export function resolveDiaryDayStatus(
  meta: DiaryDayMeta | undefined,
  mealCount: number,
): DiaryDayStatus {
  if (mealCount <= 0) return "unlogged";
  if (meta?.status === "complete") return "complete";
  return "partial";
}

export async function getDayStatusMap(): Promise<DayStatusMap> {
  return dayStatusMutex.runExclusive(async () =>
    cleanMap(await getStorage<unknown>(DAY_STATUS_KEY)),
  );
}

/** Explicitly confirm a diary day as complete. */
export async function markDayComplete(dateKey: string): Promise<DiaryDayMeta> {
  return dayStatusMutex.runExclusive(async () => {
    const map = cleanMap(await getStorage<unknown>(DAY_STATUS_KEY));
    const now = new Date().toISOString();
    const next: DiaryDayMeta = {
      status: "complete",
      updatedAt: now,
      confirmedAt: now,
    };
    map[dateKey] = next;
    await setStorage(DAY_STATUS_KEY, map);
    return next;
  });
}

/** Reopen a diary day as partial (e.g. after any food edit or manual reopen). */
export async function reopenDayAsPartial(dateKey: string): Promise<DiaryDayMeta> {
  return dayStatusMutex.runExclusive(async () => {
    const map = cleanMap(await getStorage<unknown>(DAY_STATUS_KEY));
    const now = new Date().toISOString();
    const next: DiaryDayMeta = {
      status: "partial",
      updatedAt: now,
    };
    map[dateKey] = next;
    await setStorage(DAY_STATUS_KEY, map);
    return next;
  });
}
