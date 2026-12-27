import { isCompletedWorkout } from "@/services/forge/history";
import { getAllDailyActivities } from "@/storage/daily";
import { getMealDateKeys } from "@/storage/repositories/meals";
import { getCardioMap } from "@/storage/repositories/nourish-cardio";
import type { CardioMap } from "@/types/nourish";
import type { DailyActivity } from "@/types/gymos";
import { addDaysToKey, toDateKey } from "@/utils/date";

import type { Plan } from "@/types/forge";
import { getForgeSettings } from "@/storage/repositories/forge-settings";
import { activePlan as getActivePlan } from "@/services/forge/settings";
import { peekAccountMeta } from "@/storage/repositories/account";

export type Streak = {
  days: number;
  todayActive: boolean;
  explanation?: string;
  /** Monday-based indices of days with actual logs, excluding future days. */
  loggedWeekDays?: number[];
};

export const STREAK_RULE_EXPLANATION =
  "Rest days in your plan don't break your streak, plus you have 1 grace day per week.";

/** How far back a streak is counted. */
const MAX_DAYS = 365;

function getCalendarWeekKey(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${weekNo}`;
}

export function isPlannedRestDay(dateKey: string, plan: Plan | null | undefined): boolean {
  if (!plan || !plan.schedule) return false;
  const d = new Date(`${dateKey}T12:00:00Z`);
  const weekday = String(d.getUTCDay());
  const dayId = plan.schedule[weekday];
  if (!dayId) return true; // Day not in schedule is a rest day
  const day = (plan.days || []).find((pd) => pd.id === dayId);
  if (!day || !day.exercises || day.exercises.length === 0) return true;
  return false;
}

/**
 * `hasMeals` comes from the dedicated meals store, not `activity.meals`
 * — meals no longer live embedded in the daily blob (see meals.ts), so
 * a day can be active purely from a logged meal even when it has no
 * DailyActivity record at all (`activity` undefined).
 *
 * `hasCardio` comes from the Forge cardio log (nourish-cardio.ts), which
 * is likewise its own store keyed by day: a logged cardio entry is a
 * completed one, so a cardio-only day counts without any session.
 */
function isActive(
  activity: DailyActivity | undefined,
  hasMeals: boolean,
  hasCardio: boolean,
): boolean {
  if (hasMeals || hasCardio) return true;
  if (!activity) return false;

  // A malformed record (corrupt write, partial migration) may miss an
  // array field: guard each one so the day reads as inactive instead
  // of throwing on `.length` and failing the whole streak read.
  return (
    (Array.isArray(activity.water) &&
      activity.water.length > 0) ||
    (Array.isArray(activity.workouts) &&
      activity.workouts.some(isCompletedWorkout)) ||
    (Array.isArray(activity.sleep) &&
      activity.sleep.length > 0) ||
    (Array.isArray(activity.measurements) &&
      activity.measurements.length > 0) ||
    (Array.isArray(activity.journal) &&
      activity.journal.length > 0)
  );
}

function hasCardioOn(cardio: CardioMap, dateKey: string): boolean {
  const list = cardio[dateKey];

  return Array.isArray(list) && list.length > 0;
}

/**
 * The streak as of `now`, from data already read. Pure: `now` is read once
 * by the caller, so every day key below comes from the same instant and a
 * midnight rollover mid-computation can't mix two different "todays".
 * Day keys are stepped with noon-anchored calendar arithmetic, so DST
 * shifts can't skip or repeat a day.
 */
export function computeStreak(
  all: Record<string, DailyActivity>,
  mealDateKeys: ReadonlySet<string>,
  cardio: CardioMap,
  now: Date,
  activePlan?: Plan | null,
  accountCreatedKey?: string,
): Streak {
  const todayKey = toDateKey(now);

  const activeOn = (dateKey: string): boolean => {
    if (accountCreatedKey && dateKey < accountCreatedKey) return false;
    return isActive(
      all[dateKey],
      mealDateKeys.has(dateKey),
      hasCardioOn(cardio, dateKey),
    );
  };

  const usedGraceWeeks = new Set<string>();

  const countBackFrom = (startOffset: number): number => {
    let streak = 0;

    for (let offset = startOffset; offset < MAX_DAYS; offset++) {
      const dateKey = addDaysToKey(todayKey, -offset);
      if (activeOn(dateKey)) {
        streak++;
        continue;
      }

      // If active plan is configured, check for rest days and grace days
      if (activePlan) {
        // Rest days defined by plan do not break the streak
        if (isPlannedRestDay(dateKey, activePlan)) {
          continue;
        }

        // One grace day per week
        const weekKey = getCalendarWeekKey(dateKey);
        if (!usedGraceWeeks.has(weekKey)) {
          usedGraceWeeks.add(weekKey);
          continue;
        }
      }

      break;
    }

    return streak;
  };

  if (activeOn(todayKey)) {
    return {
      days: countBackFrom(0),
      todayActive: true,
    };
  }

  // Today isn't logged yet — the streak is preserved through
  // yesterday until the day ends, so count back from there.
  return {
    days: countBackFrom(1),
    todayActive: false,
  };
}

/**
 * Always derived from storage at call time (nothing is cached), so a
 * finish, reopen or delete shows up on the next read. `now` is only
 * injectable for tests.
 */
export async function getStreak(now?: Date, includeWeek = false): Promise<Streak> {
  const [all, mealDateKeys, cardio, forgeSettings, accountMeta] = await Promise.all([
    getAllDailyActivities(),
    getMealDateKeys(),
    getCardioMap(),
    getForgeSettings().catch(() => null),
    peekAccountMeta().catch(() => null),
  ]);

  const plan = forgeSettings ? getActivePlan(forgeSettings) : null;

  // Read the clock after the data arrives, once: the day the data was
  // read in is the day the streak is judged against.
  const clock = now ?? new Date();
  const result = computeStreak(
    all,
    mealDateKeys,
    cardio,
    clock,
    plan,
    accountMeta?.createdDateKey,
  );
  if (!includeWeek) return result;

  const today = toDateKey(clock);
  const todayIndex = (clock.getDay() + 6) % 7;
  const monday = addDaysToKey(today, -todayIndex);
  const loggedWeekDays: number[] = [];
  for (let index = 0; index <= todayIndex; index++) {
    const date = addDaysToKey(monday, index);
    if (isActive(all[date], mealDateKeys.has(date), hasCardioOn(cardio, date))) {
      loggedWeekDays.push(index);
    }
  }
  return { ...result, loggedWeekDays };
}
