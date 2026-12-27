/**
 * Pure deterministic local nudge planner (zero ML, zero cloud).
 * Hard guardrails:
 * - Maximum 2 nudges per day.
 * - Never emits during quiet hours (default 22:00–08:00).
 * - Calm, factual copy — never shaming or guilt-tripping.
 */

export type NudgeKind =
  | "protein_gap"
  | "workout_target"
  | "weigh_in"
  | "streak_grace";

export type PlannedNudge = {
  id: string;
  kind: NudgeKind;
  title: string;
  body: string;
  route: string;
  priority: number; // higher fires first
};

export type NudgeInput = {
  hour: number; // 0..23
  quietStartHour?: number; // default 22
  quietEndHour?: number; // default 8
  proteinEatenG: number;
  proteinTargetG: number;
  mealsLoggedToday: number;
  workoutsLast7Days: number;
  plannedWorkoutsPerWeek: number;
  daysSinceLastWeighIn: number | null;
  streakDays: number;
  todayActive: boolean;
  /** How many nudges have already fired today. */
  sentTodayCount?: number;
};

const MAX_NUDGES_PER_DAY = 2;

export function isQuietHours(
  hour: number,
  quietStart = 22,
  quietEnd = 8,
): boolean {
  if (quietStart > quietEnd) {
    return hour >= quietStart || hour < quietEnd;
  }
  return hour >= quietStart && hour < quietEnd;
}

export function planDailyNudges(input: NudgeInput): PlannedNudge[] {
  const quietStart = input.quietStartHour ?? 22;
  const quietEnd = input.quietEndHour ?? 8;
  const sentToday = input.sentTodayCount ?? 0;

  if (sentToday >= MAX_NUDGES_PER_DAY) return [];
  if (isQuietHours(input.hour, quietStart, quietEnd)) return [];

  const candidates: PlannedNudge[] = [];

  // 1. Streak grace (evening nudge if user has an active streak & nothing logged yet)
  if (input.streakDays >= 3 && !input.todayActive && input.hour >= 18) {
    candidates.push({
      id: "nudge-streak-grace",
      kind: "streak_grace",
      title: `Keep your ${input.streakDays}-day streak going`,
      body: "A quick water, meal, or mobility log counts for today.",
      route: "/",
      priority: 90,
    });
  }

  // 2. Protein gap (late afternoon/evening when food is logged but protein lags)
  const proteinRemaining = Math.round(input.proteinTargetG - input.proteinEatenG);
  if (
    input.hour >= 16 &&
    input.mealsLoggedToday > 0 &&
    input.proteinTargetG > 0 &&
    proteinRemaining >= 30
  ) {
    candidates.push({
      id: "nudge-protein-gap",
      kind: "protein_gap",
      title: `${proteinRemaining} g protein left today`,
      body: "One protein-focused meal or snack closes most of the gap.",
      route: "/nutrition",
      priority: 80,
    });
  }

  // 3. Weekly workout target check
  if (
    input.plannedWorkoutsPerWeek > 0 &&
    input.workoutsLast7Days < input.plannedWorkoutsPerWeek &&
    input.hour >= 10 &&
    input.hour <= 19
  ) {
    const left = input.plannedWorkoutsPerWeek - input.workoutsLast7Days;
    candidates.push({
      id: "nudge-workout-target",
      kind: "workout_target",
      title: `${left} workout${left === 1 ? "" : "s"} left this week`,
      body: "Your next planned session is ready whenever you are.",
      route: "/workouts",
      priority: 65,
    });
  }

  // 4. Weigh-in cadence (morning window when last weigh-in >= 4 days ago)
  if (
    input.hour >= 7 &&
    input.hour <= 11 &&
    (input.daysSinceLastWeighIn === null || input.daysSinceLastWeighIn >= 4)
  ) {
    candidates.push({
      id: "nudge-weigh-in",
      kind: "weigh_in",
      title: "Quick morning weigh-in",
      body: "2 weigh-ins a week keeps adaptive maintenance accurate.",
      route: "/body",
      priority: 55,
    });
  }

  const remainingSlots = MAX_NUDGES_PER_DAY - sentToday;
  return candidates
    .sort((a, b) => b.priority - a.priority)
    .slice(0, remainingSlots);
}
