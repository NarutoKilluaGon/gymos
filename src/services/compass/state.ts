import AsyncStorage from "@react-native-async-storage/async-storage";
import { createMutex } from "@/storage/mutex";
import { COMPASS_CONSTANTS } from "./constants";
import type { CompassStateRecord } from "./types";

/**
 * The whole state blob is one read-modify-write. Without this lock two
 * findings marked in the same render pass (or a mark racing a dismiss)
 * each persist their own snapshot and the last writer silently drops the
 * other's key. Leaf lock: its task never acquires another mutex.
 */
const stateMutex = createMutex();

export async function getCompassState(): Promise<CompassStateRecord> {
  try {
    const raw = await AsyncStorage.getItem(COMPASS_CONSTANTS.STATE_STORAGE_KEY);
    if (!raw) return { shownAt: {}, dismissedAt: {} };
    const parsed = JSON.parse(raw);
    return {
      shownAt: typeof parsed.shownAt === "object" && parsed.shownAt ? parsed.shownAt : {},
      dismissedAt: typeof parsed.dismissedAt === "object" && parsed.dismissedAt ? parsed.dismissedAt : {},
    };
  } catch {
    return { shownAt: {}, dismissedAt: {} };
  }
}

export async function saveCompassState(state: CompassStateRecord): Promise<void> {
  try {
    await AsyncStorage.setItem(COMPASS_CONSTANTS.STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Best-effort
  }
}

export function calculateNovelty(
  findingKey: string,
  state: CompassStateRecord,
  now: number = Date.now(),
): number {
  const dismissedTime = state.dismissedAt[findingKey];
  if (dismissedTime) {
    const elapsed = now - new Date(dismissedTime).getTime();
    if (elapsed < COMPASS_CONSTANTS.DISMISSED_COOLDOWN_MS) {
      return 0;
    }
  }

  const shownTime = state.shownAt[findingKey];
  if (shownTime) {
    const elapsed = now - new Date(shownTime).getTime();
    if (elapsed < COMPASS_CONSTANTS.SHOWN_COOLDOWN_MS) {
      return 0;
    }
  }

  return 1;
}

export async function markFindingShown(findingKey: string): Promise<void> {
  await stateMutex.runExclusive(async () => {
    const state = await getCompassState();
    state.shownAt[findingKey] = new Date().toISOString();
    await saveCompassState(state);
  });
}

export async function dismissFindingAction(findingKey: string): Promise<void> {
  await stateMutex.runExclusive(async () => {
    const state = await getCompassState();
    state.dismissedAt[findingKey] = new Date().toISOString();
    await saveCompassState(state);
  });
}
