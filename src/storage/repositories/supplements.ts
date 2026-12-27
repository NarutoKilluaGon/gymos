import { appendEvent } from "@/storage/events";
import { createMutex } from "@/storage/mutex";
import {
  getStorage,
  setStorage,
} from "@/storage/storage";
import type { ID, Timestamp } from "@/types/gymos";
import { getTodayKey } from "@/utils/date";
import { createId } from "@/utils/id";

const SUPPLEMENTS_KEY = "@gymos/supplements";

/**
 * Serializes every read → modify → write against `@gymos/supplements`.
 * Three writers share this key (the Supplements screen, Home's log sheet
 * and the Hub sheet) and each one snapshots the whole stack, so without
 * this lock two overlapping edits each persist their own stale snapshot
 * and silently drop the other's change — the rule in `docs/storage.md`
 * §1.3. Leaf lock: its task never acquires another mutex.
 */
const supplementsMutex = createMutex();

export type SupplementTiming =
  | "morning"
  | "with-food"
  | "pre-workout"
  | "evening";

export type Supplement = {
  id: ID;
  name: string;
  enabled: boolean;
  createdAt: Timestamp;
  startedOn?: string;
  stoppedOn?: string;
  dosage?: string;
  timing?: SupplementTiming;
  purpose?: string;
};

export function normalizeSupplement(raw: unknown): Supplement {
  if (typeof raw !== "object" || raw === null) {
    return {
      id: createId(),
      name: "Unnamed supplement",
      enabled: true,
      createdAt: new Date().toISOString(),
    };
  }
  const s = raw as Record<string, unknown>;
  const id = typeof s.id === "string" && s.id ? s.id : createId();
  const name = typeof s.name === "string" ? s.name : "Unnamed supplement";
  const enabled = typeof s.enabled === "boolean" ? s.enabled : true;
  const createdAt =
    typeof s.createdAt === "string" ? s.createdAt : new Date().toISOString();
  const startedOn = typeof s.startedOn === "string" ? s.startedOn : undefined;
  const stoppedOn = typeof s.stoppedOn === "string" ? s.stoppedOn : undefined;
  const dosage = typeof s.dosage === "string" ? s.dosage : undefined;
  const purpose = typeof s.purpose === "string" ? s.purpose : undefined;
  const timing =
    s.timing === "morning" ||
    s.timing === "with-food" ||
    s.timing === "pre-workout" ||
    s.timing === "evening"
      ? (s.timing as SupplementTiming)
      : undefined;

  return {
    id,
    name,
    enabled,
    createdAt,
    ...(startedOn ? { startedOn } : {}),
    ...(stoppedOn ? { stoppedOn } : {}),
    ...(dosage ? { dosage } : {}),
    ...(purpose ? { purpose } : {}),
    ...(timing ? { timing } : {}),
  };
}

/**
 * Read the whole stack without taking the lock. Safe to call from inside
 * a task already holding `supplementsMutex` or the daily lock.
 */
async function readSupplementsUnlocked(): Promise<Supplement[]> {
  const stored = await getStorage<unknown[]>(SUPPLEMENTS_KEY);
  if (!Array.isArray(stored)) return [];
  return stored.map(normalizeSupplement);
}

export async function getSupplements(): Promise<Supplement[]> {
  return readSupplementsUnlocked();
}

/**
 * Typed outcome of `addSupplement`. A rejected add is a *reason*, never a
 * silent `null`, so every caller has something to tell the user.
 */
export type AddSupplementResult =
  | { ok: true; supplement: Supplement; resumed: boolean }
  | { ok: false; reason: "empty-name" | "duplicate" };

export async function addSupplement(
  name: string,
  extraOrDosage?:
    | string
    | {
        dosage?: string;
        timing?: SupplementTiming;
        startedOn?: string;
      },
  timingArg?: SupplementTiming,
): Promise<AddSupplementResult> {
  const trimmed = name.trim();

  if (!trimmed) {
    return { ok: false, reason: "empty-name" };
  }

  const extra =
    typeof extraOrDosage === "string"
      ? { dosage: extraOrDosage, timing: timingArg }
      : extraOrDosage;

  return supplementsMutex.runExclusive(async (): Promise<AddSupplementResult> => {
    const supplements = await readSupplementsUnlocked();

    const sameName = supplements.filter(
      (s) => s.name.toLowerCase() === trimmed.toLowerCase(),
    );

    // Only an active entry blocks the add. A stopped one is resumed below
    // rather than refused, so re-adding a supplement you paused works.
    if (sameName.some((s) => !s.stoppedOn)) {
      return { ok: false, reason: "duplicate" };
    }

    const stopped = sameName[0];

    if (stopped) {
      const resumed = normalizeSupplement({
        ...stopped,
        enabled: true,
        stoppedOn: undefined,
        startedOn: extra?.startedOn ?? getTodayKey(),
        ...(extra?.dosage ? { dosage: extra.dosage } : {}),
        ...(extra?.timing ? { timing: extra.timing } : {}),
      });

      await setStorage(
        SUPPLEMENTS_KEY,
        supplements.map((s) => (s.id === resumed.id ? resumed : s)),
      );

      await appendEvent("supplement.resumed", {
        supplementId: resumed.id,
        name: resumed.name,
      });

      return { ok: true, supplement: resumed, resumed: true };
    }

    const supplement: Supplement = {
      id: createId(),
      name: trimmed,
      enabled: true,
      createdAt: new Date().toISOString(),
      ...(extra?.dosage ? { dosage: extra.dosage } : {}),
      ...(extra?.timing ? { timing: extra.timing } : {}),
      startedOn: extra?.startedOn ?? getTodayKey(),
    };

    await setStorage(SUPPLEMENTS_KEY, [...supplements, supplement]);

    await appendEvent("supplement.created", {
      supplementId: supplement.id,
      name: supplement.name,
      dosage: supplement.dosage,
      timing: supplement.timing,
    });

    return { ok: true, supplement, resumed: false };
  });
}

export async function removeSupplement(
  id: string,
): Promise<void> {
  const found = await supplementsMutex.runExclusive(async () => {
    const supplements = await readSupplementsUnlocked();
    const target = supplements.find((s) => s.id === id);

    if (!target) return null;

    await setStorage(
      SUPPLEMENTS_KEY,
      supplements.filter((s) => s.id !== id),
    );

    return target;
  });

  if (found) {
    await appendEvent("supplement.archived", {
      supplementId: found.id,
      name: found.name,
    });
  }
}

export const archiveSupplement = removeSupplement;

export async function restoreSupplement(
  supplement: Supplement,
  index?: number,
): Promise<void> {
  await supplementsMutex.runExclusive(async () => {
    const supplements = await readSupplementsUnlocked();
    if (supplements.some((s) => s.id === supplement.id)) return;

    const restored = normalizeSupplement(supplement);

    if (typeof index === "number" && index >= 0 && index <= supplements.length) {
      supplements.splice(index, 0, restored);
    } else {
      supplements.push(restored);
    }

    await setStorage(SUPPLEMENTS_KEY, supplements);
  });
}

export async function setSupplementEnabled(
  id: string,
  enabled: boolean,
): Promise<void> {
  await supplementsMutex.runExclusive(async () => {
    const supplements = await readSupplementsUnlocked();

    await setStorage(
      SUPPLEMENTS_KEY,
      supplements.map((s) =>
        s.id === id ? { ...s, enabled } : s,
      ),
    );
  });
}

export async function updateSupplement(
  supplement: Supplement,
): Promise<void> {
  await supplementsMutex.runExclusive(async () => {
    const supplements = await readSupplementsUnlocked();
    const index = supplements.findIndex((s) => s.id === supplement.id);
    if (index < 0) return;

    supplements[index] = normalizeSupplement(supplement);
    await setStorage(SUPPLEMENTS_KEY, supplements);
  });
}
