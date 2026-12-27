import { appendEvent } from "@/storage/events";
import { getStorage, setStorage } from "@/storage/storage";
import { dateKeyFromTimestamp, getTodayKey } from "@/utils/date";

const ACCOUNT_KEY = "gymos.account-meta.v1";

export type TourTabKey = "app" | "home" | "forge" | "nourish" | "compass" | "hub";

export type AccountMeta = {
  /** YYYY-MM-DD when the user first set up or opened GymOS. */
  createdDateKey: string;
  displayName?: string;
  /** Which first-run tours the user has completed/dismissed. */
  seenTours: Partial<Record<TourTabKey, boolean>>;
  /** Baseline daily step band chosen to prevent double-counting. */
  stepBaselineBand?: "desk" | "normal" | "active" | "onFeet";
};

export const MAX_BACKDATE_DAYS = 14;

/**
 * Read-only lookup: returns stored account meta if present, or null without
 * creating/writing a record. Safe inside pure/derived reads like getStreak().
 */
export async function peekAccountMeta(): Promise<AccountMeta | null> {
  const existing = await getStorage<AccountMeta>(ACCOUNT_KEY);
  if (existing && typeof existing.createdDateKey === "string") {
    return {
      ...existing,
      seenTours: existing.seenTours ?? {},
    };
  }
  return null;
}

export async function getAccountMeta(): Promise<AccountMeta> {
  const existing = await peekAccountMeta();
  if (existing) return existing;

  const created: AccountMeta = {
    createdDateKey: getTodayKey(),
    seenTours: {},
  };
  await setStorage(ACCOUNT_KEY, created);
  return created;
}

export async function updateAccountMeta(
  patch: Partial<AccountMeta>,
): Promise<AccountMeta> {
  const current = await getAccountMeta();
  const next: AccountMeta = {
    ...current,
    ...patch,
    seenTours: {
      ...current.seenTours,
      ...(patch.seenTours ?? {}),
    },
  };
  await setStorage(ACCOUNT_KEY, next);
  if (
    patch.stepBaselineBand !== undefined &&
    patch.stepBaselineBand !== current.stepBaselineBand
  ) {
    await appendEvent("target.changed", {
      module: "move",
      key: "stepBaselineBand",
      from: current.stepBaselineBand ?? null,
      to: patch.stepBaselineBand,
    });
  }
  return next;
}

export async function markTourSeen(tab: TourTabKey): Promise<AccountMeta> {
  return updateAccountMeta({ seenTours: { [tab]: true } });
}

/**
 * Pure backdating policy check for workouts:
 * - Warns / disallows streak credit before account creation date.
 * - Flags dates older than MAX_BACKDATE_DAYS (14 days).
 */
export function evaluateBackdatePolicy(
  targetDateKey: string,
  todayKey: string,
  accountCreatedKey?: string,
): {
  allowed: boolean;
  countsForStreak: boolean;
  reason?: string;
} {
  if (targetDateKey > todayKey) {
    return {
      allowed: false,
      countsForStreak: false,
      reason: "Cannot log a workout in the future.",
    };
  }

  const diffDays = Math.round(
    (new Date(`${todayKey}T00:00:00`).getTime() -
      new Date(`${targetDateKey}T00:00:00`).getTime()) /
      86_400_000,
  );

  if (diffDays > MAX_BACKDATE_DAYS) {
    return {
      allowed: false,
      countsForStreak: false,
      reason: `Past workouts can only be logged up to ${MAX_BACKDATE_DAYS} days back.`,
    };
  }

  const createdDay = accountCreatedKey
    ? dateKeyFromTimestamp(accountCreatedKey) ?? accountCreatedKey.slice(0, 10)
    : undefined;

  if (createdDay && targetDateKey < createdDay) {
    return {
      allowed: true,
      countsForStreak: false,
      reason: `Before your account start date (${createdDay}) — saved for history, won't extend streaks.`,
    };
  }

  return { allowed: true, countsForStreak: true };
}
