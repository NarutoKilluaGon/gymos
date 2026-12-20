import type {
  CardioReturn,
  ChangeLogEntry,
  NourishSettings,
  SplitKey,
  TargetHistoryEntry,
} from "@/types/nourish";

/** Give a target this long before changing it again; frequent changes
 *  make it impossible to tell what is working. */
export const CHANGE_GUARD_DAYS = 14;

export const SPLITS: readonly SplitKey[] = ["45,25", "40,30", "50,20"];
export const CARDIO_RETURNS: readonly {
  value: CardioReturn;
  label: string;
}[] = [
  { value: 0.5, label: "Half" },
  { value: 1, label: "All" },
  { value: 0, label: "None" },
];

export const DEFAULT_SETTINGS: NourishSettings = {
  kcal: 2600,
  protein: 140,
  split: "45,25",
  cardioReturn: 0.5,
  weeklyRate: 0.25,
  fallbackWeightKg: 65,
  prefs: "",
  changeLog: [],
};

export const MIN_CALORIE_TARGET = 1200;
export const MAX_CALORIE_TARGET = 8000;

/**
 * Enforces safe floors and ceilings on daily calorie targets.
 */
export function clampCalories(kcal: number): {
  kcal: number;
  clamped: boolean;
  message?: string;
} {
  if (kcal < MIN_CALORIE_TARGET) {
    return {
      kcal: MIN_CALORIE_TARGET,
      clamped: true,
      message: "Capped at 1,200 kcal for safety.",
    };
  }
  if (kcal > MAX_CALORIE_TARGET) {
    return {
      kcal: MAX_CALORIE_TARGET,
      clamped: true,
      message: `Capped at ${MAX_CALORIE_TARGET.toLocaleString()} kcal for safety.`,
    };
  }
  return { kcal, clamped: false };
}

/**
 * Clamps weekly weight change to ±1% of body weight per week.
 */
export function clampWeeklyRate(
  rateKg: number,
  bodyWeightKg = 70,
): {
  rateKg: number;
  clamped: boolean;
  message?: string;
} {
  const maxRate = Math.max(0.2, Math.round(bodyWeightKg * 0.01 * 100) / 100);
  if (Math.abs(rateKg) > maxRate) {
    const clampedRate = Math.sign(rateKg) * maxRate;
    return {
      rateKg: Math.round(clampedRate * 100) / 100,
      clamped: true,
      message: `Capped at ±${maxRate} kg/week for safety (1% bodyweight).`,
    };
  }
  return { rateKg, clamped: false };
}

function finitePositive(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Coerce a stored record into valid settings; anything missing or
 *  malformed falls back to the default so a bad write can't brick the
 *  screen. */
export function normalizeSettings(raw: unknown): NourishSettings {
  if (!isRecord(raw)) return { ...DEFAULT_SETTINGS, changeLog: [] };

  const split = SPLITS.find((entry) => entry === raw.split);
  const cardioReturn = CARDIO_RETURNS.find(
    (entry) => entry.value === raw.cardioReturn,
  )?.value;
  const rate =
    typeof raw.weeklyRate === "number" && Number.isFinite(raw.weeklyRate)
      ? raw.weeklyRate
      : undefined;
  const log: ChangeLogEntry[] = Array.isArray(raw.changeLog)
    ? raw.changeLog.filter(
        (entry): entry is ChangeLogEntry =>
          isRecord(entry) &&
          typeof entry.date === "string" &&
          typeof entry.change === "string",
      )
    : [];

  const targetHistory: TargetHistoryEntry[] = Array.isArray(raw.targetHistory)
    ? raw.targetHistory.filter((entry): entry is TargetHistoryEntry => {
        if (!isRecord(entry)) return false;
        return (
          typeof entry.effectiveDate === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(entry.effectiveDate) &&
          typeof entry.kcal === "number" &&
          Number.isFinite(entry.kcal) &&
          entry.kcal > 0 &&
          typeof entry.protein === "number" &&
          Number.isFinite(entry.protein) &&
          entry.protein > 0 &&
          SPLITS.includes(entry.split as SplitKey) &&
          CARDIO_RETURNS.some((c) => c.value === entry.cardioReturn) &&
          typeof entry.weeklyRate === "number" &&
          Number.isFinite(entry.weeklyRate) &&
          typeof entry.recordedAt === "string"
        );
      })
    : [];

  return {
    kcal: finitePositive(raw.kcal) ?? DEFAULT_SETTINGS.kcal,
    protein: finitePositive(raw.protein) ?? DEFAULT_SETTINGS.protein,
    split: split ?? DEFAULT_SETTINGS.split,
    cardioReturn: cardioReturn ?? DEFAULT_SETTINGS.cardioReturn,
    weeklyRate: rate ?? DEFAULT_SETTINGS.weeklyRate,
    fallbackWeightKg:
      finitePositive(raw.fallbackWeightKg) ??
      DEFAULT_SETTINGS.fallbackWeightKg,
    prefs: typeof raw.prefs === "string" ? raw.prefs : "",
    changeLog: log,
    ...(typeof raw.schemaVersion === "number" &&
    Number.isFinite(raw.schemaVersion)
      ? { schemaVersion: raw.schemaVersion }
      : {}),
    ...(targetHistory.length > 0 ? { targetHistory } : {}),
  };
}

/** Shape of the pre-Nourish targets/profile records (read-only). */
export type LegacyTargets = {
  calories?: unknown;
  protein?: unknown;
  maintenanceCalories?: unknown;
  calorieGoal?: unknown;
  goalAdjustmentKcal?: unknown;
};

/**
 * Carry the old targets forward the first time Nourish opens: an explicit
 * calorie target wins, else maintenance ± the old goal adjustment. The old
 * records are never modified.
 */
export function settingsFromLegacy(
  targets: unknown,
  profile: unknown,
): NourishSettings {
  const legacy: LegacyTargets = isRecord(targets) ? targets : {};
  const adjustment = finitePositive(legacy.goalAdjustmentKcal) ?? 500;
  const maintenance = finitePositive(legacy.maintenanceCalories);
  const goal = legacy.calorieGoal;
  const fromMaintenance = maintenance
    ? maintenance +
      (goal === "deficit" ? -adjustment : goal === "surplus" ? adjustment : 0)
    : undefined;
  const weight = isRecord(profile) ? finitePositive(profile.weightKg) : undefined;

  return {
    ...DEFAULT_SETTINGS,
    changeLog: [],
    kcal: Math.round(
      finitePositive(legacy.calories) ??
        fromMaintenance ??
        DEFAULT_SETTINGS.kcal,
    ),
    protein: Math.round(
      finitePositive(legacy.protein) ?? DEFAULT_SETTINGS.protein,
    ),
    weeklyRate:
      goal === "deficit" ? -0.5 : goal === "maintain" ? 0 : goal === "surplus"
        ? 0.25
        : DEFAULT_SETTINGS.weeklyRate,
    fallbackWeightKg: weight ?? DEFAULT_SETTINGS.fallbackWeightKg,
  };
}

const CHANGE_LABELS: Record<
  "kcal" | "protein" | "weeklyRate" | "cardioReturn" | "split",
  string
> = {
  kcal: "Calories",
  protein: "Protein",
  weeklyRate: "Weight goal",
  cardioReturn: "Cardio added back",
  split: "Split",
};

/** Human-readable list of what differs, e.g. "Calories 2600 → 2500". */
export function describeChanges(
  previous: NourishSettings,
  next: NourishSettings,
): string[] {
  const keys = Object.keys(CHANGE_LABELS) as (keyof typeof CHANGE_LABELS)[];

  return keys
    .filter((key) => previous[key] !== next[key])
    .map((key) => `${CHANGE_LABELS[key]} ${previous[key]} → ${next[key]}`);
}

/** Whole days since the most recent logged change, or null if none. */
export function daysSinceLastChange(
  log: readonly ChangeLogEntry[],
  now: Date,
): number | null {
  const last = log[log.length - 1];

  if (!last) return null;

  const at = new Date(last.date).getTime();

  if (Number.isNaN(at)) return null;

  return Math.floor((now.getTime() - at) / 86_400_000);
}

/** True when changing targets now would be a second change inside the
 *  guard window. */
export function shouldGuardChange(
  log: readonly ChangeLogEntry[],
  now: Date,
): boolean {
  const days = daysSinceLastChange(log, now);

  return days !== null && days < CHANGE_GUARD_DAYS;
}

export function withChange(
  settings: NourishSettings,
  patch: Partial<NourishSettings>,
  description: string,
  now: Date,
): NourishSettings {
  const merged: NourishSettings = {
    ...settings,
    ...patch,
    changeLog: [
      ...settings.changeLog,
      { date: now.toISOString(), change: description },
    ],
  };

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const effectiveDate = `${year}-${month}-${day}`;

  const existingHistory = settings.targetHistory ?? [];
  const hasPriorEntry = existingHistory.some((e) => e.effectiveDate < effectiveDate);

  // Preserve the previous target BEFORE the first change on or before today so
  // changing today's target (e.g. 2000 -> 2500) never rewrites yesterday's target.
  const preservedBaseline: TargetHistoryEntry[] = [];
  if (!hasPriorEntry) {
    const yesterdayDate = new Date(now.getTime() - 86_400_000);
    const yYear = yesterdayDate.getFullYear();
    const yMonth = String(yesterdayDate.getMonth() + 1).padStart(2, "0");
    const yDay = String(yesterdayDate.getDate()).padStart(2, "0");
    const yesterdayKey = `${yYear}-${yMonth}-${yDay}`;
    preservedBaseline.push({
      effectiveDate: yesterdayKey,
      kcal: settings.kcal,
      protein: settings.protein,
      split: settings.split,
      cardioReturn: settings.cardioReturn,
      weeklyRate: settings.weeklyRate,
      recordedAt: now.toISOString(),
      note: "Previous target before change",
    });
  }

  const nextEntry: TargetHistoryEntry = {
    effectiveDate,
    kcal: merged.kcal,
    protein: merged.protein,
    split: merged.split,
    cardioReturn: merged.cardioReturn,
    weeklyRate: merged.weeklyRate,
    recordedAt: now.toISOString(),
    note: description,
  };
  const nextHistory = [
    ...existingHistory.filter((e) => e.effectiveDate !== effectiveDate),
    ...preservedBaseline,
    nextEntry,
  ].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));

  return {
    ...merged,
    targetHistory: nextHistory,
  };
}
