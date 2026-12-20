import type {
  EquipmentContext,
  LoadConvention,
  LoadType,
  MeasurementKind,
} from "@/types/forge";
import type {
  FoodProvenance,
  Meal,
  MealFood,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from "@/types/gymos";
import type { NourishSettings, TargetHistoryEntry } from "@/types/nourish";
import { toDateKey } from "@/utils/date";

export const DATA_SCHEMA_VERSION = 2;

/**
 * Derive an exercise's measurement kind WITHOUT guessing ambiguous legacy records.
 * Equipment type and measurement type are kept strictly separate.
 */
export function resolveMeasurementKind(exercise: {
  measurementKind?: MeasurementKind;
  loadType?: LoadType;
  bodyweight?: boolean;
}): MeasurementKind {
  if (exercise.measurementKind) return exercise.measurementKind;
  switch (exercise.loadType) {
    case "timed":
      return "timed";
    case "assisted":
      return "assisted_reps";
    case "bodyweight":
      return "bodyweight_reps";
    case "barbell":
    case "dumbbell":
    case "machine":
    case "cable":
      return "weighted_reps";
    case "other":
      return "unknown";
    default:
      // Legacy exercise with no loadType: only treat bodyweight flag as known.
      if (exercise.bodyweight === true) return "bodyweight_reps";
      return "unknown";
  }
}

/**
 * Derive an exercise's equipment context separately from its measurement kind.
 */
export function resolveEquipmentContext(exercise: {
  equipmentContext?: EquipmentContext;
  loadType?: LoadType;
  bodyweight?: boolean;
}): EquipmentContext {
  if (exercise.equipmentContext) return exercise.equipmentContext;
  switch (exercise.loadType) {
    case "barbell":
      return "barbell";
    case "dumbbell":
      return "dumbbell";
    case "machine":
      return "machine";
    case "cable":
      return "cable";
    case "bodyweight":
      return "bodyweight";
    case "assisted":
      return "assisted_machine";
    case "other":
      return "other";
    case "timed":
      return "unknown";
    default:
      return exercise.bodyweight === true ? "bodyweight" : "unknown";
  }
}

/**
 * Default load convention from equipment/loadType without confusing
 * one-arm/two-arm use with equipment increments.
 */
export function resolveLoadConvention(exercise: {
  loadConvention?: LoadConvention;
  loadType?: LoadType;
  measurementKind?: MeasurementKind;
}): LoadConvention {
  if (exercise.loadConvention) return exercise.loadConvention;
  if (exercise.measurementKind === "timed" || exercise.loadType === "timed") {
    return "none";
  }
  switch (exercise.loadType) {
    case "barbell":
      return "total_load";
    case "dumbbell":
      return "per_limb";
    case "machine":
    case "cable":
      return "stack";
    case "bodyweight":
      return "added_load";
    case "assisted":
      return "assistance";
    default:
      return "unknown";
  }
}

/**
 * Idempotent read-time adapter for a performed WorkoutSet.
 * Preserves legacy fields verbatim; never invents missing duration/distance/bodyweight
 * and never guesses ambiguous legacy records.
 */
export function normalizeWorkoutSet(
  set: WorkoutSet,
  exercise?: {
    measurementKind?: MeasurementKind;
    loadType?: LoadType;
    bodyweight?: boolean;
    loadConvention?: LoadConvention;
  },
): WorkoutSet {
  const kind =
    set.measurementKind ??
    (exercise ? resolveMeasurementKind(exercise) : "unknown");
  const loadConvention =
    set.loadConvention ??
    (exercise ? resolveLoadConvention({ ...exercise, measurementKind: kind }) : "unknown");

  const next: WorkoutSet = {
    ...set,
    measurementKind: kind,
    loadConvention,
  };

  if (kind === "timed") {
    // Only read legacy `reps` as durationSec when the original type is known to be timed.
    if (
      next.durationSec === undefined &&
      typeof set.reps === "number" &&
      Number.isFinite(set.reps) &&
      set.reps >= 0
    ) {
      next.durationSec = set.reps;
    }
  } else if (kind === "assisted_reps") {
    // Preserve original weight; expose non-negative assistance explicitly if known.
    if (
      next.assistance === undefined &&
      typeof set.weight === "number" &&
      Number.isFinite(set.weight)
    ) {
      next.assistance = Math.abs(set.weight);
    }
  } else if (kind === "unknown" && !set.legacyMeaning) {
    next.legacyMeaning = "unknown";
  }

  return next;
}

/**
 * Idempotent normalizer for a WorkoutExercise.
 * Preserves legacy fields and separates equipment context from measurement kind.
 */
export function normalizeWorkoutExercise(
  exercise: WorkoutExercise,
): WorkoutExercise {
  const measurementKind = resolveMeasurementKind(exercise);
  const equipmentContext = resolveEquipmentContext(exercise);
  const loadConvention = resolveLoadConvention({
    ...exercise,
    measurementKind,
  });

  return {
    ...exercise,
    measurementKind,
    equipmentContext,
    loadConvention,
    ...(measurementKind === "unknown" && !exercise.legacyMeaning
      ? { legacyMeaning: "unknown" as const }
      : {}),
    sets: exercise.sets.map((s) =>
      normalizeWorkoutSet(s, {
        measurementKind,
        loadType: exercise.loadType,
        bodyweight: exercise.bodyweight,
        loadConvention,
      }),
    ),
  };
}

/**
 * Idempotent normalizer for a WorkoutSession.
 * Safe to run multiple times; does not invent bodyweight or rewrite legacy values.
 */
export function normalizeWorkoutSession(
  session: WorkoutSession,
): WorkoutSession {
  const date = session.date ?? toDateKey(new Date(session.startedAt));
  return {
    ...session,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : session.date,
    schemaVersion: session.schemaVersion ?? DATA_SCHEMA_VERSION,
    exercises: session.exercises.map(normalizeWorkoutExercise),
  };
}

/**
 * Honest provenance helper: legacy entries without stored provenance read as "unknown".
 */
export function getFoodProvenance(entry: {
  provenance?: FoodProvenance;
}): FoodProvenance {
  if (entry.provenance) return entry.provenance;
  return {
    category: "unknown",
    portionQuality: "unknown",
  };
}

/**
 * Idempotent normalizer for a Meal diary entry.
 * Preserves all legacy nutrition/portion fields without guessing missing values.
 */
export function normalizeMealRecord(meal: Meal): Meal {
  const parsed = new Date(meal.timestamp);
  const date =
    meal.date ??
    (Number.isNaN(parsed.getTime()) ? undefined : toDateKey(parsed));

  const foods: MealFood[] | undefined = meal.foods?.map((food) => ({
    ...food,
    provenance: food.provenance ?? getFoodProvenance(food),
  }));

  return {
    ...meal,
    ...(date ? { date } : {}),
    provenance: meal.provenance ?? getFoodProvenance(meal),
    ...(foods ? { foods } : {}),
    schemaVersion: meal.schemaVersion ?? DATA_SCHEMA_VERSION,
  };
}

/**
 * Return the Nourish targets that were effective on `dateKey` (YYYY-MM-DD).
 * Older days use the target history snapshot that applied on or before that date.
 * If no snapshot applies on or before `dateKey`, returns the earliest known
 * snapshot or current settings without mutating history.
 */
export function getEffectiveTargetForDate(
  settings: NourishSettings,
  dateKey: string,
): {
  kcal: number;
  protein: number;
  split: NourishSettings["split"];
  cardioReturn: NourishSettings["cardioReturn"];
  weeklyRate: number;
  fromHistory: boolean;
  effectiveDate?: string;
} {
  const history = settings.targetHistory;
  if (!history || history.length === 0) {
    return {
      kcal: settings.kcal,
      protein: settings.protein,
      split: settings.split,
      cardioReturn: settings.cardioReturn,
      weeklyRate: settings.weeklyRate,
      fromHistory: false,
    };
  }

  const sorted = [...history].sort((a, b) =>
    a.effectiveDate.localeCompare(b.effectiveDate),
  );

  let match: TargetHistoryEntry | undefined;
  for (const entry of sorted) {
    if (entry.effectiveDate <= dateKey) {
      match = entry;
    } else {
      break;
    }
  }

  // Never treat a future target snapshot as historical fact for an earlier date.
  if (!match) {
    return {
      kcal: settings.kcal,
      protein: settings.protein,
      split: settings.split,
      cardioReturn: settings.cardioReturn,
      weeklyRate: settings.weeklyRate,
      fromHistory: false,
    };
  }

  return {
    kcal: match.kcal,
    protein: match.protein,
    split: match.split,
    cardioReturn: match.cardioReturn,
    weeklyRate: match.weeklyRate,
    fromHistory: true,
    effectiveDate: match.effectiveDate,
  };
}

/**
 * Record a target snapshot for `effectiveDate` without rewriting earlier dates.
 */
export function appendTargetHistory(
  settings: NourishSettings,
  effectiveDate: string,
  recordedAt: string,
  note?: string,
): TargetHistoryEntry[] {
  const existing = settings.targetHistory ?? [];
  const nextEntry: TargetHistoryEntry = {
    effectiveDate,
    kcal: settings.kcal,
    protein: settings.protein,
    split: settings.split,
    cardioReturn: settings.cardioReturn,
    weeklyRate: settings.weeklyRate,
    recordedAt,
    ...(note ? { note } : {}),
  };

  const filtered = existing.filter(
    (entry) => entry.effectiveDate !== effectiveDate,
  );
  return [...filtered, nextEntry].sort((a, b) =>
    a.effectiveDate.localeCompare(b.effectiveDate),
  );
}
