import { getAllDailyActivities } from "@/storage/daily";
import { getEvents } from "@/storage/events";
import { getMeasurements } from "@/storage/repositories/measurements";
import { getProgressPhotos } from "@/storage/repositories/progress-photos";
import { getSupplements } from "@/storage/repositories/supplements";
import { getAllSessions } from "@/storage/repositories/workout-sessions";
import { activePlan } from "@/services/forge/settings";
import { getNorthStar } from "@/storage/repositories/north-star";
import { getNourishSettings } from "@/storage/repositories/nourish-settings";
import { getForgeSettings } from "@/storage/repositories/forge-settings";
import { getAllSteps } from "@/storage/repositories/steps";
import { getLengthUnit, getWeightUnit } from "@/storage/repositories/preferences";
import { getTodayKey } from "@/utils/date";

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

export async function loadCompassDataContext(): Promise<CompassDataContext> {
  const today = getTodayKey();

  const [
    sessions,
    dailyActivities,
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
    getEvents().catch(() => []),
    getMeasurements().catch(() => []),
    getProgressPhotos().catch(() => []),
    getSupplements().catch(() => []),
    getAllSteps().catch(() => ({})),
    getNorthStar().catch(() => null),
    getNourishSettings().catch(() => ({ calorieTarget: 2000, proteinTarget: 150 })),
    getForgeSettings().catch(() => ({ restSeconds: 90 })),
    getWeightUnit().catch(() => "lb" as const),
    getLengthUnit().catch(() => "in" as const),
  ]);

  const resolvedPlan = forgeSettings ? activePlan(forgeSettings as any) : null;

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
    calorieTarget: (nourishSettings as any)?.calorieTarget || 2000,
    proteinTarget: (nourishSettings as any)?.proteinTarget || 150,
    weightUnit: (weightUnit as any) || "lb",
    lengthUnit: (lengthUnit as any) || "in",
    restTargetSeconds: (forgeSettings as any)?.restSeconds || 90,
  };
}

export async function getCompassFindings(): Promise<{
  findings: Finding[];
  context: CompassDataContext;
}> {
  const context = await loadCompassDataContext();

  // Version stamp from latest event or today
  const latestEvent = context.events[context.events.length - 1];
  const versionStamp = `${context.today}:${latestEvent?.timestamp || "0"}:${context.sessions.length}`;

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
