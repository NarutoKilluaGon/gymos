import { NORTH_STAR_STORAGE_KEY } from "@/storage/constants";
import { appendEvent } from "@/storage/events";
import { getStorage, setStorage } from "@/storage/storage";
import type {
  GoalDirection,
  GoalType,
  MeasurementType,
  MeasurementUnit,
  NorthStar,
  StructuredNorthStarMetric,
} from "@/types/gymos";

/**
 * The North Star is unset until the user sets one.
 *
 * This used to seed a hardcoded placeholder ("18 inch biceps") whenever
 * nothing was stored, which made `getNorthStar()` never return null and
 * therefore made the editor unreachable: every caller treated the
 * placeholder as the user's own goal. An unset goal is now `null`, so
 * callers must decide what to show (empty state) and the editor stays
 * reachable in every state.
 */

const MEASUREMENT_TYPES: readonly MeasurementType[] = [
  "weight",
  "bodyFat",
  "biceps",
  "waist",
  "chest",
  "thigh",
];

const MEASUREMENT_UNITS: readonly MeasurementUnit[] = [
  "kg",
  "lb",
  "in",
  "cm",
  "%",
];

const GOAL_TYPES: readonly GoalType[] = [
  "gainMuscle",
  "loseWeight",
  "buildStrength",
  "maintainWeight",
  "improveEndurance",
];

const GOAL_DIRECTIONS: readonly GoalDirection[] = ["down", "up", "maintain"];

function isMeasurementType(value: unknown): value is MeasurementType {
  return (
    typeof value === "string" &&
    MEASUREMENT_TYPES.includes(value as MeasurementType)
  );
}

function isMeasurementUnit(value: unknown): value is MeasurementUnit {
  return (
    typeof value === "string" &&
    MEASUREMENT_UNITS.includes(value as MeasurementUnit)
  );
}

function isGoalType(value: unknown): value is GoalType {
  return (
    typeof value === "string" && GOAL_TYPES.includes(value as GoalType)
  );
}

function isGoalDirection(value: unknown): value is GoalDirection {
  return (
    typeof value === "string" &&
    GOAL_DIRECTIONS.includes(value as GoalDirection)
  );
}

/**
 * Coerce a stored record into a `NorthStar`, or `null` when there is
 * nothing usable. Unknown/legacy extra fields are ignored; every field
 * this reads is optional so records written before the structured goal
 * existed keep loading. `targetUnit` was the pre-fix name for `unit` and
 * is folded in rather than dropped.
 */
export function normalizeNorthStar(raw: unknown): NorthStar | null {
  if (typeof raw !== "object" || raw === null) return null;

  const n = raw as Record<string, unknown>;

  const title = typeof n.title === "string" ? n.title.trim() : "";
  if (!title) return null;

  const why = typeof n.why === "string" ? n.why : "";
  const lastChangedAt =
    typeof n.lastChangedAt === "string" ? n.lastChangedAt : new Date().toISOString();

  const metric = isMeasurementType(n.metric) ? n.metric : undefined;

  // `unit` wins; the legacy `targetUnit` is the fallback.
  const unit = isMeasurementUnit(n.unit)
    ? n.unit
    : isMeasurementUnit(n.targetUnit)
      ? n.targetUnit
      : undefined;

  const targetValue =
    typeof n.targetValue === "number" && Number.isFinite(n.targetValue)
      ? n.targetValue
      : undefined;

  const baseline =
    typeof n.baseline === "number" && Number.isFinite(n.baseline)
      ? n.baseline
      : undefined;

  const goalType = isGoalType(n.goalType) ? n.goalType : undefined;
  const direction = isGoalDirection(n.direction) ? n.direction : undefined;

  let structuredMetric: StructuredNorthStarMetric | undefined;
  if (typeof n.structuredMetric === "object" && n.structuredMetric !== null) {
    const sm = n.structuredMetric as Record<string, unknown>;
    if (
      (sm.kind === "measurement" || sm.kind === "lift" || sm.kind === "custom") &&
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
    ...(typeof n.by === "string" && /^\d{4}-\d{2}-\d{2}$/.test(n.by) ? { by: n.by } : {}),
    ...(goalType ? { goalType } : {}),
    ...(metric ? { metric } : {}),
    ...(targetValue !== undefined ? { targetValue } : {}),
    ...(unit ? { unit } : {}),
    ...(structuredMetric ? { structuredMetric } : {}),
    ...(baseline !== undefined ? { baseline } : {}),
    ...(direction ? { direction } : {}),
  };
}

/** The user's goal, or `null` when they have not set one yet. */
export async function getNorthStar(): Promise<NorthStar | null> {
  const stored = await getStorage<unknown>(NORTH_STAR_STORAGE_KEY);

  return stored ? normalizeNorthStar(stored) : null;
}

/**
 * Keep `goalType` (which older readers — Compass labels, insights copy —
 * still expect) in step with the direction the user picked.
 */
export function deriveGoalType(
  direction: GoalDirection | undefined,
  metric: MeasurementType | undefined,
): GoalType | undefined {
  if (!direction) return undefined;
  if (direction === "maintain") return "maintainWeight";
  if (metric === "weight") {
    return direction === "down" ? "loseWeight" : "gainMuscle";
  }
  return direction === "down" ? "loseWeight" : "buildStrength";
}

/**
 * Persist the goal.
 *
 * A `title` is required — an untitled goal is not a goal, and silently
 * storing one would put the user back in the "placeholder goal" state
 * this repository no longer creates. Callers validate before calling;
 * this throw is the backstop.
 */
export async function saveNorthStar(
  input: (Partial<NorthStar> & Pick<NorthStar, "title">) | NorthStar,
): Promise<NorthStar> {
  const previous = await getNorthStar();

  const draft: NorthStar = {
    ...(input as NorthStar),
    title: String(input.title ?? "").trim(),
    why: typeof input.why === "string" ? input.why : "",
    lastChangedAt: new Date().toISOString(),
  };

  if (!draft.title) {
    throw new Error("A North Star needs a title");
  }

  // Keep the legacy goal label consistent with the chosen direction.
  if (!draft.goalType) {
    const derived = deriveGoalType(draft.direction, draft.metric);
    if (derived) draft.goalType = derived;
  }

  const normalized = normalizeNorthStar(draft);
  if (!normalized) {
    throw new Error("A North Star needs a title");
  }

  await setStorage(NORTH_STAR_STORAGE_KEY, normalized);

  await appendEvent("northstar.changed", {
    previousTitle: previous?.title ?? "",
    newTitle: normalized.title,
  });

  if (previous?.targetValue !== normalized.targetValue) {
    await appendEvent("target.changed", {
      module: "body",
      key: normalized.metric ?? "northstar",
      from: previous?.targetValue,
      to: normalized.targetValue,
    });
  }

  return normalized;
}
