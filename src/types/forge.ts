import type { MuscleGroup } from "@/data/exercises";

/** One exercise in a plan day. `weight` is in kg whatever the display unit. */
export type PlanExercise = {
  exerciseId: string;
  name: string;
  sets: number;
  /** Rep target as text, e.g. "8-10" or "5". */
  reps: string;
  weight: number;
  tip?: string;
  /** Linked with the NEXT exercise as a superset. */
  superset?: boolean;
  /** Additive v2 data contract fields (optional for legacy records). */
  measurementKind?: MeasurementKind;
  equipmentContext?: EquipmentContext;
  loadConvention?: LoadConvention;
  progression?: ProgressionRuleConfig;
};

export type PlanDay = {
  id: string;
  name: string;
  exercises: PlanExercise[];
};

export type Plan = {
  id: string;
  name: string;
  days: PlanDay[];
  /** Weekday ("0" = Sunday … "6") to day id. Used when `rotate` is off. */
  schedule: Record<string, string>;
  /** Cycle through days in order instead of using weekdays. */
  rotate: boolean;
  /** Deload week: fewer sets, lighter loads. */
  deload: boolean;
  updatedAt: string;
};

export type ForgeSettings = {
  plans: Plan[];
  activePlanId: string;
  /** Rest timer length after a completed set, seconds. 0 turns it off. */
  restSeconds: number;
  /** Barbell weight for the plate calculator, kg. */
  barKg: number;
  /** Routines from the old Workouts screen were turned into a plan. */
  routinesImported: boolean;
  /** Additive v2 schema version (absent on v1 records). */
  schemaVersion?: number;
  /** Whether Forge surfaces progression suggestions (default true when absent). */
  suggestionsEnabled?: boolean;
  /** User gym presets in native equipment units. */
  equipmentIncrements?: Partial<Record<EquipmentContext, { increment: number; unit: "kg" | "lb" }>>;
};

export type LoadType =
  | "barbell"
  | "dumbbell"
  | "machine"
  | "cable"
  | "bodyweight"
  | "assisted"
  | "timed"
  | "other";

/** What a set actually measures — kept separate from equipment type. */
export type MeasurementKind =
  | "weighted_reps"
  | "bodyweight_reps"
  | "assisted_reps"
  | "timed"
  | "distance"
  | "unknown";

/** Equipment context used to perform the exercise. */
export type EquipmentContext =
  | "barbell"
  | "dumbbell"
  | "machine"
  | "cable"
  | "bodyweight"
  | "assisted_machine"
  | "band"
  | "other"
  | "unknown";

/** How a logged weight number should be interpreted. */
export type LoadConvention =
  | "total_load"
  | "per_limb"
  | "stack"
  | "added_load"
  | "assistance"
  | "none"
  | "unknown";

/** Equipment-aware progression configuration kept in native unit. */
export type ProgressionRuleConfig = {
  increment?: number;
  unit?: "kg" | "lb";
  availableWeights?: number[];
  loadConvention?: LoadConvention;
};

export type RepTarget = {
  kind: "fixed" | "range" | "amrap";
  min?: number;
  max?: number;
};

export type CustomExercise = {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  bodyweight: boolean;
  loadType?: LoadType;
  measurementKind?: MeasurementKind;
  equipmentContext?: EquipmentContext;
  loadConvention?: LoadConvention;
  progression?: ProgressionRuleConfig;
  primaryMuscles?: string[];
  archived?: boolean;
};

/** An exercise as the Forge screens use it, from any source. */
export type CatalogExercise = {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  bodyweight: boolean;
  secondary?: string;
  how?: string;
  custom?: boolean;
  loadType?: LoadType;
  measurementKind?: MeasurementKind;
  equipmentContext?: EquipmentContext;
  loadConvention?: LoadConvention;
  progression?: ProgressionRuleConfig;
  primaryMuscles?: string[];
  aliases?: string[];
  archived?: boolean;
};

