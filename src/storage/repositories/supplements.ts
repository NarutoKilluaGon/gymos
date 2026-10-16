import { appendEvent } from "@/storage/events";
import {
  getStorage,
  setStorage,
} from "@/storage/storage";
import type { ID, Timestamp } from "@/types/gymos";
import { getTodayKey } from "@/utils/date";
import { createId } from "@/utils/id";

const SUPPLEMENTS_KEY = "@gymos/supplements";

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

export async function getSupplements(): Promise<Supplement[]> {
  const stored = await getStorage<unknown[]>(SUPPLEMENTS_KEY);
  if (!Array.isArray(stored)) return [];
  return stored.map(normalizeSupplement);
}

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
): Promise<Supplement | null> {
  const trimmed = name.trim();

  if (!trimmed) {
    return null;
  }

  const extra =
    typeof extraOrDosage === "string"
      ? { dosage: extraOrDosage, timing: timingArg }
      : extraOrDosage;

  const supplements = await getSupplements();

  const existing = supplements.some(
    (s) =>
      s.name.toLowerCase() === trimmed.toLowerCase(),
  );

  if (existing) {
    return null;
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

  supplements.push(supplement);

  await setStorage(SUPPLEMENTS_KEY, supplements);

  await appendEvent("supplement.created", {
    supplementId: supplement.id,
    name: supplement.name,
    dosage: supplement.dosage,
    timing: supplement.timing,
  });

  return supplement;
}

export async function removeSupplement(
  id: string,
): Promise<void> {
  const supplements = await getSupplements();
  const found = supplements.find((s) => s.id === id);

  await setStorage(
    SUPPLEMENTS_KEY,
    supplements.filter((s) => s.id !== id),
  );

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
  const supplements = await getSupplements();
  if (!supplements.some((s) => s.id === supplement.id)) {
    if (typeof index === "number" && index >= 0 && index <= supplements.length) {
      supplements.splice(index, 0, supplement);
    } else {
      supplements.push(supplement);
    }
    await setStorage(SUPPLEMENTS_KEY, supplements);
  }
}

export async function setSupplementEnabled(
  id: string,
  enabled: boolean,
): Promise<void> {
  const supplements = await getSupplements();

  await setStorage(
    SUPPLEMENTS_KEY,
    supplements.map((s) =>
      s.id === id ? { ...s, enabled } : s,
    ),
  );
}

export async function updateSupplement(
  supplement: Supplement,
): Promise<void> {
  const supplements = await getSupplements();
  const index = supplements.findIndex((s) => s.id === supplement.id);
  if (index >= 0) {
    supplements[index] = normalizeSupplement(supplement);
    await setStorage(SUPPLEMENTS_KEY, supplements);
  }
}