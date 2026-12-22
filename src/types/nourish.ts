import type {
  CardioActivity,
  FoodProvenance,
  ID,
  Micronutrients,
  NutrientCoverageMap,
  NutritionBasis,
} from "@/types/gymos";

/** Carb/fat calorie shares, stored as "carbPct,fatPct" (protein is set in
 *  grams, so the split covers what is left). */
export type SplitKey = "45,25" | "40,30" | "50,20";

/** How much logged cardio is added back to the day's calorie budget. */
export type CardioReturn = 0 | 0.5 | 1;

export type ChangeLogEntry = {
  /** ISO timestamp of the change. */
  date: string;
  change: string;
};

/** Snapshot of Nourish targets effective from a specific local date (YYYY-MM-DD). */
export type TargetHistoryEntry = {
  effectiveDate: string;
  kcal: number;
  protein: number;
  split: SplitKey;
  cardioReturn: CardioReturn;
  weeklyRate: number;
  recordedAt: string;
  note?: string;
};

/** Explicit diary day completion status (never inferred from totals/counts). */
export type DiaryDayStatus = "unlogged" | "partial" | "complete";

export type DiaryDayMeta = {
  status: DiaryDayStatus;
  updatedAt: string;
  confirmedAt?: string;
};

export type NourishSettings = {
  /** Daily calorie target before any cardio add-back. */
  kcal: number;
  /** Daily protein target, grams. */
  protein: number;
  split: SplitKey;
  cardioReturn: CardioReturn;
  /** Desired body-weight change, kg per week (negative = loss). */
  weeklyRate: number;
  /** Used for cardio estimates until a weight has been logged. */
  fallbackWeightKg: number;
  /** Free-text dislikes/restrictions; filters suggestions. */
  prefs: string;
  changeLog: ChangeLogEntry[];
  /** Additive v2 schema version and historical target snapshots. */
  schemaVersion?: number;
  targetHistory?: TargetHistoryEntry[];
};

export type FeelValue = 1 | 2 | 3;
export type DayFeel = Record<string, FeelValue>;
/** Keyed by "YYYY-MM-DD". */
export type FeelMap = Record<string, DayFeel>;

export type CardioLog = {
  id: string;
  activity?: CardioActivity;
  name: string;
  detail: string;
  minutes: number;
  kcal: number;
  loggedAt: string;
  durationMin?: number;
  distanceKm?: number;
  steps?: number;
};
export type CardioMap = Record<string, CardioLog[]>;

export type DraftSource = "recent" | "saved" | "catalog" | "ai" | "local" | "manual";

/** One food in the "check before saving" list. Nutrition is for the stated
 *  `qty`; `multiplier` (the ×0.25 stepper) scales it on save. */
export type DraftItem = {
  /** UI identity for stable review editing; never used as a food database ID. */
  draftId?: string;
  name: string;
  qty: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  /** 0..1 */
  confidence: number;
  multiplier: number;
  source: DraftSource;
  note?: string;
  entryId?: string;
  category?: "dish" | "drink" | "ingredient" | "spice" | "packaged";
  assumption?: string;
  aiSource?: "model" | "web";
  zeroCalorieOk?: boolean;
  /** Additive v2 provenance & basis preserved across draft -> save -> reuse. */
  provenance?: FoodProvenance;
  basis?: NutritionBasis;
  recipeId?: ID;
  recipeVersion?: number;
  nutrientCoverage?: NutrientCoverageMap;
} & Micronutrients;
