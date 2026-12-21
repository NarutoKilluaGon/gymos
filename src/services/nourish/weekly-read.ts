import { daysOnTarget, mealByMeal, type DayView } from "@/services/nourish/insights";
import { groupIntoOccasions } from "@/services/nourish/timeline-occasions";
import type { NourishSettings } from "@/types/nourish";
import { dateFromKey } from "@/utils/date";

export type WeeklyRead = {
  summary: string;
  actions: { do: string; why: string }[];
  /** Logged days the read is based on. */
  basedOnDays: number;
};

const MIN_DAYS = 3;
const MAX_ACTIONS = 3;
const FEEL_HUNGRY_BELOW = 1.6;
const MIN_FEEL_RATINGS = 3;

const round = (value: number) => Math.round(value);
const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * Patterns and actions from the last two weeks, derived only from what
 * was logged: weakest-protein meal, meals that left you hungry, weekend
 * drift and the weight trend. With too little data it says so rather than
 * inventing a story.
 */
export function buildWeeklyRead(input: {
  /** Last 14 days, oldest first (logged or not). */
  days: readonly DayView[];
  settings: Pick<NourishSettings, "kcal" | "protein" | "weeklyRate">;
  /** kg/week from recent weigh-ins, or null when there is no trend yet. */
  weightSlope: number | null;
}): WeeklyRead {
  // R12: Use confirmed complete days only for intake comparisons and patterns.
  // Partial days (e.g. breakfast-only) never masquerade as low-intake days.
  const logged = input.days.filter(
    (day) => day.status === "complete" && day.totals !== null,
  );
  const partialCount = input.days.filter((day) => day.status === "partial").length;

  if (logged.length < MIN_DAYS) {
    const partialNote =
      partialCount > 0
        ? ` (${plural(partialCount, "partial day")} excluded)`
        : "";
    return {
      summary: `Only ${plural(logged.length, "complete day")} confirmed in the last two weeks${partialNote}, which is too little to spot intake patterns. Confirm a few more complete days and this read will get sharper.`,
      actions: [],
      basedOnDays: logged.length,
    };
  }

  const mean = (pick: (day: DayView) => number) =>
    logged.reduce((sum, day) => sum + pick(day), 0) / logged.length;
  const avgCalories = mean((day) => day.totals?.calories ?? 0);
  const avgProtein = mean((day) => day.totals?.protein ?? 0);
  // R12: Compare each complete day against the target effective on THAT date
  // when historical targets are available (fallback to current settings).
  const avgProteinTarget = mean(
    (day) => day.proteinTarget ?? input.settings.protein,
  );
  const onTarget = daysOnTarget(logged);
  const { rows, weakest } = mealByMeal(logged);

  const actions: { do: string; why: string }[] = [];
  const notes: string[] = [];

  if (input.weightSlope !== null && Number.isFinite(input.weightSlope)) {
    notes.push(`Recent weight trend: ${input.weightSlope >= 0 ? "+" : ""}${input.weightSlope.toFixed(2)} kg/week. This alone does not tell us how to change your calorie target.`);
  }

  if (avgProtein < avgProteinTarget * 0.9) {
    actions.push({
      do: weakest
        ? `Review your protein logs, starting with ${weakest.slot}`
        : "Review your protein logs",
      why: weakest
        ? `Your logs average ${round(avgProtein)}g against a ${round(avgProteinTarget)}g target, and ${weakest.slot} is your lightest meal at ${round(weakest.protein)}g. Check for missing entries before changing what you eat.`
        : `Your logs average ${round(avgProtein)}g against a ${round(avgProteinTarget)}g target. Check for missing entries before changing what you eat.`,
    });
  } else {
    notes.push(`Logged protein averages ${round(avgProtein)}g a day against your ${round(avgProteinTarget)}g target.`);
  }

  const hungry = rows.find((row) => {
    const ratings = logged.filter((day) => day.record?.feel[row.slot]).length;

    return (
      ratings >= MIN_FEEL_RATINGS &&
      row.feel > 0 &&
      row.feel < FEEL_HUNGRY_BELOW
    );
  });

  if (hungry) {
    actions.push({
      do: `Make ${hungry.slot} more filling`,
      why: `You usually rate it "Still hungry". More protein or fiber there should help.`,
    });
  }

  const tooFull = rows.find((row) => {
    const ratings = logged.filter((day) => {
      if (day.record?.feel[row.slot] !== undefined) return true;
      const dayMeals = day.record?.meals ?? [];
      const occasions = groupIntoOccasions(dayMeals, undefined, day.record?.feel);
      return occasions.some((o) => o.slot === row.slot && o.feel !== undefined);
    }).length;

    return (
      ratings >= MIN_FEEL_RATINGS &&
      row.feel > 2.4
    );
  });

  if (tooFull) {
    actions.push({
      do: `Lighten ${tooFull.slot} slightly`,
      why: `You often rate it "Too full". Smaller portions or spreading food across the day can keep energy steady.`,
    });
  }

  const weekend = logged.filter((day) => {
    const dow = dateFromKey(day.key).getDay();

    return dow === 0 || dow === 6;
  });
  const weekday = logged.filter((day) => !weekend.includes(day));

  if (weekend.length >= 2 && weekday.length >= 4) {
    const weekendAvg =
      weekend.reduce((sum, day) => sum + (day.totals?.calories ?? 0), 0) /
      weekend.length;
    const weekdayAvg =
      weekday.reduce((sum, day) => sum + (day.totals?.calories ?? 0), 0) /
      weekday.length;
    const drift = weekendAvg - weekdayAvg;

    if (Math.abs(drift) > weekdayAvg * 0.1) {
      actions.push({
        do: "Plan weekend meals ahead",
        why: `Weekends run ${round(Math.abs(drift))} kcal ${drift > 0 ? "higher" : "lower"} than weekdays.`,
      });
    }
  }

  const summary = [
    `Across ${plural(logged.length, "logged day")} your entries averaged ${round(avgCalories)} kcal and ${round(avgProtein)}g protein, landing within 10% of your budget on ${onTarget}.`,
    "These totals may be incomplete if some food was not logged.",
    ...notes,
  ].join(" ");

  return {
    summary,
    actions: actions.slice(0, MAX_ACTIONS),
    basedOnDays: logged.length,
  };
}
