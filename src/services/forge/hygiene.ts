import { isWorkSet, sessionVolumeKg } from "@/services/forge/load";
import type { WorkoutSession, WorkoutSet } from "@/types/gymos";
import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";

export const VALID_SESSION_MIN_SETS = 3;
export const VALID_SESSION_MIN_DURATION_MS = 5 * 60_000;
export const OUTLIER_VOLUME_MULTIPLIER = 5;
export const OUTLIER_MIN_PRIOR_WEEKS = 4;
export const SANITY_MAX_REPS = 100;
export const SANITY_MAX_WEIGHT_KG = 500;
export const SANITY_MAX_WEIGHT_LB = 1100;

/**
 * Shared v2 valid-session predicate.
 * A session is valid for analytics when:
 * - finished (`endedAt`)
 * - not ignored by the user (`!ignoreInAnalytics`)
 * - AND either explicitly kept (`keepInAnalytics`) OR has >= 3 completed
 *   working sets AND duration >= 5 minutes (missing duration on backdated
 *   entries falls back to checking working sets only).
 */
export function isValidSession(session: WorkoutSession | undefined | null): boolean {
  if (!session || typeof session !== "object") return false;
  if (!session.endedAt) return false;
  if (session.ignoreInAnalytics) return false;
  if (session.keepInAnalytics) return true;

  let workingSetCount = 0;
  if (Array.isArray(session.exercises)) {
    for (const ex of session.exercises) {
      if (!Array.isArray(ex?.sets)) continue;
      for (const s of ex.sets) {
        if (s && isWorkSet(s)) workingSetCount++;
      }
    }
  }
  if (workingSetCount < VALID_SESSION_MIN_SETS) return false;

  const dur =
    typeof session.durationMs === "number" && Number.isFinite(session.durationMs)
      ? session.durationMs
      : session.backdated
        ? VALID_SESSION_MIN_DURATION_MS
        : Math.max(
            0,
            new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime(),
          );

  return dur >= VALID_SESSION_MIN_DURATION_MS;
}

export function validSessions(sessions: readonly WorkoutSession[]): WorkoutSession[] {
  return sessions.filter(isValidSession);
}

/** Input sanity check — soft warning only, never blocks entry. */
export function checkSetSanity(input: {
  reps?: number;
  weight?: number;
  unit: "kg" | "lb";
  confirmedUnusual?: boolean;
}): { flagged: boolean; warning?: string } {
  if (input.confirmedUnusual) return { flagged: false };

  const repsTooHigh = typeof input.reps === "number" && Number.isFinite(input.reps) && input.reps > SANITY_MAX_REPS;
  const maxWeight = input.unit === "kg" ? SANITY_MAX_WEIGHT_KG : SANITY_MAX_WEIGHT_LB;
  const weightTooHigh = typeof input.weight === "number" && Number.isFinite(input.weight) && input.weight > maxWeight;

  if (repsTooHigh || weightTooHigh) {
    return { flagged: true, warning: "Is that right?" };
  }
  return { flagged: false };
}

export function isFlaggedSet(set: WorkoutSet, fallbackUnit: "kg" | "lb" = "kg"): boolean {
  return checkSetSanity({
    reps: set.reps,
    weight: set.weight,
    unit: set.unit ?? fallbackUnit,
    confirmedUnusual: set.confirmedUnusual,
  }).flagged;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function weekKeyForDate(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00`);
  const diffToMon = (d.getDay() + 6) % 7;
  return addDaysToKey(dateKey, -diffToMon);
}

/**
 * Flags weekly volume buckets (or sessions) that exceed 5x the median of the
 * previous 8 valid weeks (requires at least 4 prior valid weeks).
 */
export function detectOutlierWeeks(
  sessions: readonly WorkoutSession[],
): {
  weekVolumes: { weekStart: string; volumeKg: number; isOutlier: boolean; medianPriorKg: number | null }[];
  outlierWeekStarts: Set<string>;
} {
  const totals = new Map<string, number>();
  for (const s of validSessions(sessions)) {
    const dk = s.date || dateKeyFromTimestamp(s.startedAt);
    if (!dk) continue;
    const wk = weekKeyForDate(dk);
    totals.set(wk, (totals.get(wk) ?? 0) + sessionVolumeKg(s));
  }

  const orderedWeeks = [...totals.keys()].sort((a, b) => a.localeCompare(b));
  const weekVolumes: { weekStart: string; volumeKg: number; isOutlier: boolean; medianPriorKg: number | null }[] = [];
  const outlierWeekStarts = new Set<string>();

  for (let i = 0; i < orderedWeeks.length; i++) {
    const wk = orderedWeeks[i]!;
    const vol = totals.get(wk) ?? 0;
    const prior = orderedWeeks
      .slice(Math.max(0, i - 8), i)
      .map((k) => totals.get(k) ?? 0)
      .filter((v) => v > 0);

    if (prior.length >= OUTLIER_MIN_PRIOR_WEEKS) {
      const med = median(prior);
      const isOutlier = med > 0 && vol > med * OUTLIER_VOLUME_MULTIPLIER;
      if (isOutlier) outlierWeekStarts.add(wk);
      weekVolumes.push({ weekStart: wk, volumeKg: vol, isOutlier, medianPriorKg: med });
    } else {
      weekVolumes.push({ weekStart: wk, volumeKg: vol, isOutlier: false, medianPriorKg: null });
    }
  }

  return { weekVolumes, outlierWeekStarts };
}

/**
 * Data trust line for Compass aggregates.
 */
export function buildDataTrustLine(loggedDays: number, totalDays: number): string {
  const safeTotal = Math.max(1, Math.round(totalDays));
  const safeLogged = Math.max(0, Math.min(safeTotal, Math.round(loggedDays)));
  return `Based on ${safeLogged} of ${safeTotal} days logged`;
}

/**
 * Only emit a comparison line when both windows have data.
 */
export function safeComparisonLine(
  currentN: number,
  previousN: number,
  format: () => string,
): string | null {
  if (currentN <= 0 || previousN <= 0) return null;
  return format();
}
