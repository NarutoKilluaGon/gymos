import { START_SNAPSHOT_STORAGE_KEY } from "@/storage/constants";
import { getStorage, setStorage } from "@/storage/storage";
import type { StartSnapshot } from "@/types/experiments";

export function normalizeStartSnapshot(raw: unknown): StartSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
  return {
    capturedAt: typeof r.capturedAt === "string" ? r.capturedAt : new Date().toISOString(),
    date: r.date,
    ...(typeof r.weight === "number" && Number.isFinite(r.weight) && r.weight > 0
      ? { weight: r.weight }
      : {}),
    ...(r.weightUnit === "kg" || r.weightUnit === "lb" ? { weightUnit: r.weightUnit } : {}),
    ...(typeof r.waist === "number" && Number.isFinite(r.waist) && r.waist > 0
      ? { waist: r.waist }
      : {}),
    ...(r.waistUnit === "in" || r.waistUnit === "cm" ? { waistUnit: r.waistUnit } : {}),
    ...(typeof r.photoId === "string" && r.photoId ? { photoId: r.photoId } : {}),
  };
}

export async function getStartSnapshot(): Promise<StartSnapshot | null> {
  const raw = await getStorage<unknown>(START_SNAPSHOT_STORAGE_KEY);
  return normalizeStartSnapshot(raw);
}

export async function saveStartSnapshot(input: StartSnapshot): Promise<StartSnapshot> {
  const normalized = normalizeStartSnapshot(input);
  if (!normalized) throw new Error("Invalid start snapshot");
  await setStorage(START_SNAPSHOT_STORAGE_KEY, normalized);
  return normalized;
}
