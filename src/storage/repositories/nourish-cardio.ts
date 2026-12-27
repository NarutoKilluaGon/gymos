import { appendEvent } from "@/storage/events";
import { createMutex } from "@/storage/mutex";
import { getStorage, setStorage } from "@/storage/storage";
import type { CardioLog, CardioMap } from "@/types/nourish";
import { createId } from "@/utils/id";

const CARDIO_KEY = "@gymos/nourish-cardio";
const cardioMutex = createMutex();

function clean(raw: unknown): CardioMap {
  const out: CardioMap = {};

  if (typeof raw !== "object" || raw === null) return out;

  for (const [day, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;

    const valid = list.filter(
      (entry): entry is CardioLog =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as CardioLog).id === "string" &&
        typeof (entry as CardioLog).kcal === "number" &&
        Number.isFinite((entry as CardioLog).kcal),
    );

    if (valid.length > 0) out[day] = valid;
  }

  return out;
}

export async function getCardioMap(): Promise<CardioMap> {
  return cardioMutex.runExclusive(async () =>
    clean(await getStorage<unknown>(CARDIO_KEY)),
  );
}

export async function addCardioLog(
  dateKey: string,
  entry: Omit<CardioLog, "id" | "loggedAt">,
): Promise<CardioLog> {
  const log = await cardioMutex.runExclusive(async () => {
    const map = clean(await getStorage<unknown>(CARDIO_KEY));
    const created: CardioLog = {
      ...entry,
      id: createId(),
      loggedAt: new Date().toISOString(),
    };

    map[dateKey] = [...(map[dateKey] ?? []), created];

    await setStorage(CARDIO_KEY, map);

    return created;
  });

  await appendEvent("workout.cardio.logged", {
    workoutId: `daily-${dateKey}`,
    cardioId: log.id,
    activity: log.activity ?? log.name,
    durationMin: log.minutes ?? log.durationMin ?? 0,
    ...(log.distanceKm !== undefined ? { distanceKm: log.distanceKm } : {}),
    calories: Math.round(log.kcal),
  });

  return log;
}

export async function removeCardioLog(
  dateKey: string,
  id: string,
): Promise<void> {
  const existed = await cardioMutex.runExclusive(async () => {
    const map = clean(await getStorage<unknown>(CARDIO_KEY));
    const before = (map[dateKey] ?? []).length;
    const remaining = (map[dateKey] ?? []).filter((log) => log.id !== id);

    if (remaining.length === 0) delete map[dateKey];
    else map[dateKey] = remaining;

    await setStorage(CARDIO_KEY, map);
    return remaining.length < before;
  });

  if (existed) {
    await appendEvent("workout.cardio.removed", {
      workoutId: `daily-${dateKey}`,
      cardioId: id,
    });
  }
}

export async function restoreCardioLog(
  dateKey: string,
  log: CardioLog,
  index?: number,
): Promise<void> {
  await cardioMutex.runExclusive(async () => {
    const map = clean(await getStorage<unknown>(CARDIO_KEY));
    const list = [...(map[dateKey] ?? [])];
    if (!list.some((l) => l.id === log.id)) {
      if (typeof index === "number" && index >= 0 && index <= list.length) {
        list.splice(index, 0, log);
      } else {
        list.push(log);
      }
      map[dateKey] = list;
      await setStorage(CARDIO_KEY, map);
    }
  });
}
