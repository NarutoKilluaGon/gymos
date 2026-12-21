import { appendEvent } from "@/storage/events";
import { createMutex } from "@/storage/mutex";
import {
  getStorage,
  setStorage,
} from "@/storage/storage";
import { getSupplements, type Supplement } from "@/storage/repositories/supplements";
import { addDaysToKey, dateKeyFromTimestamp, getTodayKey } from "@/utils/date";

const SUPPLEMENT_LOGS_KEY = "@gymos/supplement-logs";

/**
 * A dose is Taken, Skipped, or Not yet. "Not yet" is the absence of an
 * entry, so old `boolean` data still loads: `true` was taken, `false` was
 * an explicit skip (the old screen wrote `false` on uncheck), and a
 * missing key has never been answered.
 */
export type SupplementDoseState = "taken" | "skipped" | "not-yet";

/** Stored value: the new string, or the legacy boolean. */
export type StoredDose = boolean | "taken" | "skipped";

export type SupplementDayLogs = Record<string, StoredDose>;

type SupplementLogsByDate = Record<
  string, // dateKey, e.g. "2026-09-08"
  SupplementDayLogs
>;

/**
 * Serializes every read → modify → write against `@gymos/supplement-logs`.
 * Each dose write snapshots the whole day map, so two doses ticked in quick
 * succession (Home's sheet and the screen) would otherwise drop one another
 * (`docs/storage.md` §1.3). Leaf lock — never acquires another mutex, so it
 * is safe to call from inside a daily-locked transaction.
 */
const supplementLogsMutex = createMutex();

async function readLogsUnlocked(): Promise<SupplementLogsByDate> {
  return (await getStorage<SupplementLogsByDate>(SUPPLEMENT_LOGS_KEY)) ?? {};
}

/** Normalise a stored entry, including the pre-three-state booleans. */
export function doseStateOf(value: StoredDose | undefined): SupplementDoseState {
  if (value === true || value === "taken") return "taken";
  if (value === false || value === "skipped") return "skipped";

  return "not-yet";
}

export async function getSupplementLogsForDate(
  dateKey: string = getTodayKey(),
): Promise<SupplementDayLogs> {
  const all = await readLogsUnlocked();

  return all[dateKey] ?? {};
}

export async function getAllSupplementLogs(): Promise<
  Record<string, SupplementDayLogs>
> {
  return readLogsUnlocked();
}

/**
 * Write one entry (or remove it with null) under the logs lock, then emit
 * the matching event. The stored value is whatever the caller supplied, so
 * the legacy boolean callers keep writing booleans and every reader
 * normalises through `doseStateOf`.
 */
async function writeDose(
  dateKey: string,
  supplementId: string,
  value: StoredDose | null,
): Promise<void> {
  await supplementLogsMutex.runExclusive(async () => {
    const all = await readLogsUnlocked();
    const day: SupplementDayLogs = { ...(all[dateKey] ?? {}) };

    if (value === null) {
      delete day[supplementId];
    } else {
      day[supplementId] = value;
    }

    const next = { ...all };

    if (Object.keys(day).length === 0) {
      delete next[dateKey];
    } else {
      next[dateKey] = day;
    }

    await setStorage(SUPPLEMENT_LOGS_KEY, next);
  });
}

async function emitDoseEvent(
  dateKey: string,
  supplementId: string,
  state: Exclude<SupplementDoseState, "not-yet">,
): Promise<void> {
  try {
    const supplements = await getSupplements();
    const found = supplements.find((s) => s.id === supplementId);
    const name = found?.name ?? supplementId;

    if (state === "taken") {
      await appendEvent("supplement.taken", {
        supplementId,
        name,
        date: dateKey,
        dosage: found?.dosage,
      });
    } else {
      await appendEvent("supplement.skipped", {
        supplementId,
        name,
        date: dateKey,
      });
    }
  } catch {
    // Best effort event logging
  }
}

/**
 * Record a dose state. "not-yet" removes the entry, so an unanswered day
 * stays distinguishable from an explicit skip.
 */
export async function setSupplementDose(
  dateKey: string,
  supplementId: string,
  state: SupplementDoseState,
): Promise<void> {
  await writeDose(
    dateKey,
    supplementId,
    state === "not-yet" ? null : state,
  );

  if (state !== "not-yet") {
    await emitDoseEvent(dateKey, supplementId, state);
  }
}

/**
 * Back-compat wrapper for the one-tap checkboxes (Home, Hub). Writes the
 * original boolean shape — `true` taken, `false` an explicit skip — so a
 * downgrade still reads these entries correctly.
 */
export async function setSupplementTaken(
  dateKey: string,
  supplementId: string,
  taken: boolean,
): Promise<void> {
  await writeDose(dateKey, supplementId, taken);
  await emitDoseEvent(dateKey, supplementId, taken ? "taken" : "skipped");
}

export type SupplementProgress = {
  total: number;
  taken: number;
};

/** Active means enabled and not stopped — the one filter everywhere. */
export function isActiveSupplement(
  supplement: Supplement,
  dateKey: string = getTodayKey(),
): boolean {
  if (!supplement.enabled) return false;
  if (!supplement.stoppedOn) return true;

  return normalizeDayKey(supplement.stoppedOn)! > dateKey;
}

function normalizeDayKey(value: string | undefined): string | null {
  if (!value) return null;

  return value.includes("T")
    ? dateKeyFromTimestamp(value)
    : value;
}

/**
 * Count how many of today's active supplements have been taken.
 * Returns 0/0 when nothing is configured.
 */
export async function getEnabledSupplementProgress(
  dateKey: string = getTodayKey(),
): Promise<SupplementProgress> {
  const supplements = await getSupplements();

  const active = supplements.filter((s) => isActiveSupplement(s, dateKey));

  if (active.length === 0) {
    return { total: 0, taken: 0 };
  }

  const logs = await getSupplementLogsForDate(dateKey);

  const taken = active.filter((s) => doseStateOf(logs[s.id]) === "taken").length;

  return { total: active.length, taken };
}

export type SupplementAdherence = {
  taken: number;
  skipped: number;
  notYet: number;
  eligibleDays: number;
  /** Taken ÷ eligible days, 0–100. Null before the supplement existed. */
  percent: number | null;
};

const ADHERENCE_WINDOW_DAYS = 30;

/**
 * Days taken over the days the supplement existed, capped to a 30-day
 * window. Counts only from `startedOn` and stops at `stoppedOn`, so a new
 * or stopped supplement is not judged for days it did not exist.
 */
export function computeSupplementAdherence(
  supplement: Supplement,
  allLogs: Record<string, SupplementDayLogs>,
  todayKey: string = getTodayKey(),
): SupplementAdherence {
  const windowStart = addDaysToKey(todayKey, -(ADHERENCE_WINDOW_DAYS - 1));
  const startedOn = normalizeDayKey(supplement.startedOn);
  const stoppedOn = normalizeDayKey(supplement.stoppedOn);

  const from = startedOn && startedOn > windowStart ? startedOn : windowStart;
  const to = stoppedOn && stoppedOn < todayKey ? stoppedOn : todayKey;

  if (from > to) {
    return { taken: 0, skipped: 0, notYet: 0, eligibleDays: 0, percent: null };
  }

  let taken = 0;
  let skipped = 0;
  let notYet = 0;
  let eligibleDays = 0;

  for (
    let key = from;
    key <= to;
    key = addDaysToKey(key, 1)
  ) {
    eligibleDays++;

    const state = doseStateOf(allLogs[key]?.[supplement.id]);

    if (state === "taken") taken++;
    else if (state === "skipped") skipped++;
    else notYet++;
  }

  return {
    taken,
    skipped,
    notYet,
    eligibleDays,
    percent: eligibleDays > 0 ? Math.round((taken / eligibleDays) * 100) : null,
  };
}
