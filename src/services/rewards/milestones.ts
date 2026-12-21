export type MilestoneKind =
  | "weekly_plan_met"
  | "valid_pr"
  | "returned_after_break"
  | "complete_diary_day";

export type Milestone = {
  kind: MilestoneKind;
  title: string;
  detail: string;
};

/**
 * Restrained milestone evaluator.
 * - Rewards planned weekly consistency (rest days and deloads are compatible
 *   with success), valid personal records, returning after a break, and
 *   explicit diary completion.
 * - NEVER awards points for eating less, adding more entries, inflating volume,
 *   or preserving an unbroken daily streak.
 * - Respects `muted` so celebrations can be turned off entirely.
 */
export function evaluateMilestones(input: {
  muted?: boolean;
  plannedWorkoutsThisWeek?: number;
  completedWorkoutsThisWeek?: number;
  deloadActive?: boolean;
  validPrCount?: number;
  daysSinceLastWorkout?: number | null;
  returnedToday?: boolean;
  diaryConfirmedCompleteToday?: boolean;
}): Milestone[] {
  if (input.muted) return [];

  const milestones: Milestone[] = [];

  const planned = input.plannedWorkoutsThisWeek ?? 0;
  const completed = input.completedWorkoutsThisWeek ?? 0;
  if (planned > 0 && completed >= planned) {
    milestones.push({
      kind: "weekly_plan_met",
      title: input.deloadActive ? "Deload week completed" : "Weekly plan met",
      detail: `${completed} of ${planned} planned sessions done. Rest days count as part of the plan.`,
    });
  }

  if ((input.validPrCount ?? 0) > 0) {
    const count = input.validPrCount!;
    milestones.push({
      kind: "valid_pr",
      title: count === 1 ? "New personal record" : `${count} personal records`,
      detail: "Comparable logged performance improved over your previous best.",
    });
  }

  if (
    input.returnedToday &&
    typeof input.daysSinceLastWorkout === "number" &&
    input.daysSinceLastWorkout >= 7
  ) {
    milestones.push({
      kind: "returned_after_break",
      title: "Welcome back",
      detail: `Back after ${input.daysSinceLastWorkout} days away.`,
    });
  }

  if (input.diaryConfirmedCompleteToday) {
    milestones.push({
      kind: "complete_diary_day",
      title: "Diary day complete",
      detail: "Confirmed as a complete record for today.",
    });
  }

  return milestones;
}
