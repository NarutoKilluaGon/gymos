import { NORTH_STAR_STORAGE_KEY } from "@/storage/constants";
import { appendEvent } from "@/storage/events";
import { getStorage, setStorage } from "@/storage/storage";
import type {
  GoalType,
  MeasurementType,
  MeasurementUnit,
  NorthStar,
  StructuredNorthStarMetric,
} from "@/types/gymos";

const DEFAULT_NORTH_STAR: NorthStar = {
  title: "18 inch biceps",
  why: "Build the physique I want.",
  lastChangedAt: new Date().toISOString(),
};

export function normalizeNorthStar(raw: unknown): NorthStar {
  if (typeof raw !== "object" || raw === null) return DEFAULT_NORTH_STAR;
  const n = raw as Record<string, unknown>;
  const title =
    typeof n.title === "string" ? n.title : DEFAULT_NORTH_STAR.title;
  const why = typeof n.why === "string" ? n.why : DEFAULT_NORTH_STAR.why;
  const lastChangedAt =
    typeof n.lastChangedAt === "string"
      ? n.lastChangedAt
      : new Date().toISOString();

  let structuredMetric: StructuredNorthStarMetric | undefined;
  if (typeof n.structuredMetric === "object" && n.structuredMetric !== null) {
    const sm = n.structuredMetric as Record<string, unknown>;
    if (
      (sm.kind === "measurement" ||
        sm.kind === "lift" ||
        sm.kind === "custom") &&
      typeof sm.key === "string" &&
      typeof sm.targetValue === "number" &&
      typeof sm.unit === "string"
    ) {
      structuredMetric = {
        kind: sm.kind,
        key: sm.key,
        targetValue: sm.targetValue,
        unit: sm.unit,
      };
    }
  }

  return {
    title,
    why,
    lastChangedAt,
    ...(n.goalType ? { goalType: n.goalType as GoalType } : {}),
    ...(n.metric ? { metric: n.metric as MeasurementType } : {}),
    ...(typeof n.targetValue === "number" ? { targetValue: n.targetValue } : {}),
    ...(n.unit ? { unit: n.unit as MeasurementUnit } : {}),
    ...(structuredMetric ? { structuredMetric } : {}),
  };
}

export async function getNorthStar(): Promise<NorthStar> {
  const stored = await getStorage<unknown>(NORTH_STAR_STORAGE_KEY);

  return stored ? normalizeNorthStar(stored) : DEFAULT_NORTH_STAR;
}

export async function saveNorthStar(
  northStar: (Partial<NorthStar> & Pick<NorthStar, "title">) | NorthStar,
): Promise<void> {
  const previous = await getNorthStar();
  const normalized = normalizeNorthStar(northStar);

  await setStorage(
    NORTH_STAR_STORAGE_KEY,
    normalized,
  );

  await appendEvent("northstar.changed", {
    previousTitle: previous.title,
    newTitle: normalized.title,
  });

  if (previous.targetValue !== normalized.targetValue) {
    await appendEvent("target.changed", {
      module: "body",
      key: normalized.metric ?? "northstar",
      from: previous.targetValue,
      to: normalized.targetValue,
    });
  }
}
