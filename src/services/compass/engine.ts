import { getAllDailyActivities } from "@/storage/daily";
import { getEvents } from "@/storage/events";
import { getAllMeals } from "@/storage/repositories/meals";
import { getMeasurements } from "@/storage/repositories/measurements";
import { getProgressPhotos } from "@/storage/repositories/progress-photos";
import { getSupplements } from "@/storage/repositories/supplements";
import { getAllSessions } from "@/storage/repositories/workout-sessions";
import { activePlan, DEFAULT_FORGE_SETTINGS } from "@/services/forge/settings";
import { DEFAULT_SETTINGS } from "@/services/nourish/targets";
import { getNorthStar } from "@/storage/repositories/north-star";
import { getNourishSettings } from "@/storage/repositories/nourish-settings";
import { getForgeSettings } from "@/storage/repositories/forge-settings";
import { getAllSteps } from "@/storage/repositories/steps";
import { getLengthUnit, getWeightUnit } from "@/storage/repositories/preferences";
import { dateKeyFromTimestamp, getTodayKey } from "@/utils/date";
import type { DailyActivity, Meal } from "@/types/gymos";

import { COMPASS_CONSTANTS } from "./constants";
import { ALL_COMPASS_RULES } from "./rules";
import { calculateNovelty, getCompassState, markFindingShown } from "./state";
import type { CompassDataContext, CompassStateRecord, Finding } from "./types";

/**
 * Pure evaluation function over loaded context.
 * Used for instant computation and benchmark tests.
 */
export function evaluateRules(
  ctx: CompassDataContext,
  state: CompassStateRecord,
  now: number = Date.now(),
): Finding[] {
  const scored: { finding: Finding; score: number }[] = [];

  for (const rule of ALL_COMPASS_RULES) {
    const finding = rule(ctx);
    if (!finding) continue;

    const novelty = calculateNovelty(finding.id, state, now);
    const score = finding.importance * finding.confidence * novelty;

    if (score >= COMPASS_CONSTANTS.MIN_SCORE_THRESHOLD) {
      scored.push({ finding, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  return scored
    .slice(0, COMPASS_CONSTANTS.MAX_FINDINGS_TO_SHOW)
    .map((s) => s.finding);
}

// In-memory cache for data-version memoization
let cachedVersionStamp: string | null = null;
let cachedFindings: Finding[] | null = null;

export function invalidateCompassCache(): void {
  cachedVersionStamp = null;
  cachedFindings = null;
}

/**
 * Meals live in their own store (`@gymos/meals`) since the daily blob was
 * split, so `activity.meals` is empty for anything logged after that
 * migration. Compass rules and stats still read nutrition off
 * `dailyActivities`, which used to silently under-count every day logged
 * in the new store. Fold the real meals back into the context once, here,
 * so every consumer reads the same numbers as Nourish.
 *
 * Days that still hold legacy embedded meals keep them; days with meals
 * in the dedicated store get exactly those (by id, no duplication).
 */
function mergeMealsIntoActivities(
  dailyActivities: Record<string, DailyActivity>,
  meals: Meal[],
): Record<string, DailyActivity> {
  if (meals.length === 0) return dailyActivities;

  const byDate = new Map<string, Meal[]>();
  for (const meal of meals) {
    const key = dateKeyFromTimestamp(meal.timestamp);
    if (key === null) continue;

    const list = byDate.get(key);
    if (list) {
      list.push(meal);
    } else {
      byDate.set(key, [meal]);
    }
  }

  if (byDate.size === 0) return dailyActivities;

  const merged: Record<string, DailyActivity> = { ...dailyActivities };

  for (const [key, list] of byDate) {
    const existing = merged[key];
    merged[key] = existing
      ? { ...existing, meals: list }
      : {
          date: key,
          water: [],
          workouts: [],
          meals: list,
          sleep: [],
          measurements: [],
          journal: [],
        };
  }

  return merged;
}

export async function loadCompassDataContext(): Promise<CompassDataContext> {
  const today = getTodayKey();

  const [
    sessions,
    rawDailyActivities,
    meals,
    events,
    measurements,
    photos,
    supplements,
    steps,
    northStar,
    nourishSettings,
    forgeSettings,
    weightUnit,
    lengthUnit,
  ] = await Promise.all([
    getAllSessions().catch(() => []),
    getAllDailyActivities().catch(() => ({})),
    getAllMeals().catch(() => []),
    getEvents().catch(() => []),
    getMeasurements().catch(() => []),
    getProgressPhotos().catch(() => []),
    getSupplements().catch(() => []),
    getAllSteps().catch(() => ({})),
    getNorthStar().catch(() => null),
    getNourishSettings().catch(() => DEFAULT_SETTINGS),
    getForgeSettings().catch(() => DEFAULT_FORGE_SETTINGS),
    getWeightUnit().catch(() => "lb" as const),
    getLengthUnit().catch(() => "in" as const),
  ]);

  const resolvedPlan = activePlan(forgeSettings);
  const dailyActivities = mergeMealsIntoActivities(rawDailyActivities, meals);

  return {
    today,
    sessions,
    dailyActivities,
    events,
    measurements,
    photos,
    supplements,
    steps,
    activePlan: resolvedPlan,
    northStar,
    calorieTarget: nourishSettings.kcal,
    proteinTarget: nourishSettings.protein,
    weightUnit,
    lengthUnit,
    restTargetSeconds: forgeSettings.restSeconds,
  };
}

export async function getCompassFindings(): Promise<{
  findings: Finding[];
  context: CompassDataContext;
}> {
  const context = await loadCompassDataContext();

  // Version stamp covering every input the rules read. Measurements,
  // photos, sleep, water and supplements all append an event, but the
  // counts are included too so a cache hit never outlives a write that
  // happened without one (e.g. an imported or restored record).
  const latestEvent = context.events[context.events.length - 1];
  const mealCount = Object.values(context.dailyActivities).reduce(
    (sum, act) => sum + (act.meals?.length ?? 0),
    0,
  );
  const versionStamp = [
    context.today,
    context.calorieTarget,
    context.proteinTarget,
    context.weightUnit,
    context.lengthUnit,
    context.restTargetSeconds,
    context.events.length,
    latestEvent?.id ?? "0",
    context.sessions.length,
    context.measurements.length,
    context.photos.length,
    context.supplements.length,
    mealCount,
    Object.keys(context.steps).length,
  ].join(":");

  if (cachedVersionStamp === versionStamp && cachedFindings !== null) {
    return { findings: cachedFindings, context };
  }

  const state = await getCompassState();
  const findings = evaluateRules(context, state);

  // Mark top findings as shown asynchronously
  for (const f of findings) {
    void markFindingShown(f.id);
  }

  cachedVersionStamp = versionStamp;
  cachedFindings = findings;

  return { findings, context };
}
