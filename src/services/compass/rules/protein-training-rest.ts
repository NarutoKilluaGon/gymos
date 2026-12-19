import { addDaysToKey } from "@/utils/date";
import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkProteinTrainingRest(ctx: CompassDataContext): Finding | null {
  const trainingDayKeys = new Set(
    ctx.sessions
      .filter((s) => Boolean(s.endedAt) && s.date)
      .map((s) => s.date!),
  );

  const trainProtein: number[] = [];
  const restProtein: number[] = [];

  // Look back 28 days (local date keys — these are compared with stored
  // day keys, which are always local).
  for (let i = 0; i < 28; i++) {
    const dateKey = addDaysToKey(ctx.today, -i);
    const activity = ctx.dailyActivities[dateKey];
    if (!activity || !activity.meals || activity.meals.length === 0) continue;

    let dayProtein = 0;
    for (const m of activity.meals) {
      dayProtein += m.protein || 0;
    }

    if (dayProtein <= 0) continue;

    if (trainingDayKeys.has(dateKey)) {
      trainProtein.push(dayProtein);
    } else {
      restProtein.push(dayProtein);
    }
  }

  if (
    trainProtein.length < COMPASS_CONSTANTS.PROTEIN_TRAINING_REST_MIN_TRAIN_DAYS ||
    restProtein.length < COMPASS_CONSTANTS.PROTEIN_TRAINING_REST_MIN_REST_DAYS
  ) {
    return null;
  }

  const trainAvg = trainProtein.reduce((a, b) => a + b, 0) / trainProtein.length;
  const restAvg = restProtein.reduce((a, b) => a + b, 0) / restProtein.length;
  const diff = Math.abs(trainAvg - restAvg);

  if (diff < COMPASS_CONSTANTS.PROTEIN_TRAINING_REST_MIN_DIFF_G) {
    return null;
  }

  const trainRounded = Math.round(trainAvg);
  const restRounded = Math.round(restAvg);
  const sentence = `Protein averaged ${trainRounded} g on training days vs ${restRounded} g on rest days.`;
  const evidence = `n = ${trainProtein.length} training days, ${restProtein.length} rest days, last 28 days`;

  return {
    id: `protein-training-rest::${ctx.today}`,
    ruleId: "protein-training-rest",
    module: "nourish",
    sentence,
    evidence,
    importance: 0.7,
    confidence: Math.min(1, (trainProtein.length + restProtein.length) / 16),
    window: {
      from: addDaysToKey(ctx.today, -27),
      to: ctx.today,
    },
  };
}
