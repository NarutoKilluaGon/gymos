import { sessionVolumeKg } from "@/services/forge/load";
import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkSleepTraining(ctx: CompassDataContext): Finding | null {
  const sessions = [...ctx.sessions]
    .filter((s) => Boolean(s.endedAt) && s.date)
    .sort((a, b) => a.date!.localeCompare(b.date!));

  if (sessions.length < 10) return null;

  // Build daily sleep hours lookup
  const sleepHoursByDate = new Map<string, number>();
  for (const [dateKey, act] of Object.entries(ctx.dailyActivities)) {
    if (act.sleep && act.sleep.length > 0) {
      let totalMin = 0;
      for (const sl of act.sleep) {
        if (sl.startedAt && sl.endedAt) {
          totalMin +=
            (new Date(sl.endedAt).getTime() - new Date(sl.startedAt).getTime()) /
            60_000;
        }
      }
      if (totalMin > 0) {
        sleepHoursByDate.set(dateKey, totalMin / 60);
      }
    }
  }

  let lowVolWithLowSleepCount = 0;

  for (let i = 4; i < sessions.length; i++) {
    const prior4 = sessions.slice(i - 4, i);
    const prior4AvgVol =
      prior4.reduce((sum, s) => sum + sessionVolumeKg(s), 0) / 4;
    const currentVol = sessionVolumeKg(sessions[i]);

    if (prior4AvgVol <= 0) continue;

    // Check if volume is >= 10% below average
    if (currentVol < prior4AvgVol * (1 - COMPASS_CONSTANTS.SLEEP_TRAINING_VOLUME_DROP_PCT / 100)) {

      // Check sleep in 3 nights before session date
      const sessionDateMs = new Date(sessions[i].date!).getTime();
      let sleepSum = 0;
      let sleepCount = 0;
      for (let d = 1; d <= 3; d++) {
        const priorDate = new Date(sessionDateMs - d * 86_400_000)
          .toISOString()
          .slice(0, 10);
        const hrs = sleepHoursByDate.get(priorDate);
        if (hrs !== undefined) {
          sleepSum += hrs;
          sleepCount++;
        }
      }

      if (sleepCount > 0 && sleepSum / sleepCount < COMPASS_CONSTANTS.SLEEP_TRAINING_HOURS_THRESHOLD) {
        lowVolWithLowSleepCount++;
      }
    }
  }

  if (lowVolWithLowSleepCount < COMPASS_CONSTANTS.SLEEP_TRAINING_MIN_SESSIONS) {
    return null;
  }

  const sentence = "Lower volume sessions tended to follow nights with less than 6.5 h of sleep.";
  const evidence = `n = ${lowVolWithLowSleepCount} sessions with lower volume, last 28 days`;

  return {
    id: `sleep-training::${ctx.today}`,
    ruleId: "sleep-training",
    module: "sleep",
    sentence,
    evidence,
    importance: 0.75,
    confidence: Math.min(1, lowVolWithLowSleepCount / 10),
    window: {
      from: sessions[0].date || ctx.today,
      to: ctx.today,
    },
  };
}
