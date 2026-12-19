import { sessionVolumeKg } from "@/services/forge/load";
import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

/**
 * "Lower volume after short sleep" is only worth saying when the other
 * side of the comparison exists. Counting only the co-occurrences let six
 * low-volume sessions after poor sleep read as a pattern even if every
 * well-slept night also produced low volume. This now requires at least
 * `SLEEP_TRAINING_MIN_PER_GROUP` low-volume sessions on each side, and the
 * copy states that it is a pattern in the logs, not a cause.
 */
export function checkSleepTraining(ctx: CompassDataContext): Finding | null {
  const sessions = [...ctx.sessions]
    .filter((s) => Boolean(s.endedAt) && s.date)
    .sort((a, b) => a.date!.localeCompare(b.date!));

  if (sessions.length < COMPASS_CONSTANTS.SLEEP_TRAINING_MIN_SESSIONS) {
    return null;
  }

  // Build daily sleep hours lookup, grouped by local day key.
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

  let lowSleepLowVolume = 0;
  let normalSleepLowVolume = 0;

  for (let i = 4; i < sessions.length; i++) {
    const prior4 = sessions.slice(i - 4, i);
    const prior4AvgVol =
      prior4.reduce((sum, s) => sum + sessionVolumeKg(s), 0) / 4;
    const currentVol = sessionVolumeKg(sessions[i]);

    if (prior4AvgVol <= 0) continue;

    // Only sessions at least 10% below the prior four-session average.
    if (
      currentVol >=
      prior4AvgVol *
        (1 - COMPASS_CONSTANTS.SLEEP_TRAINING_VOLUME_DROP_PCT / 100)
    ) {
      continue;
    }

    // Average the three nights before the session, using the same local
    // date keys the sleep log is stored under.
    const sessionDate = sessions[i].date!;
    let sleepSum = 0;
    let sleepCount = 0;
    for (let d = 1; d <= 3; d++) {
      const hrs = sleepHoursByDate.get(addDaysToKey(sessionDate, -d));
      if (hrs !== undefined) {
        sleepSum += hrs;
        sleepCount++;
      }
    }

    // No sleep logged around this session: it cannot speak to either side.
    if (sleepCount === 0) continue;

    if (
      sleepSum / sleepCount <
      COMPASS_CONSTANTS.SLEEP_TRAINING_HOURS_THRESHOLD
    ) {
      lowSleepLowVolume++;
    } else {
      normalSleepLowVolume++;
    }
  }

  if (
    lowSleepLowVolume < COMPASS_CONSTANTS.SLEEP_TRAINING_MIN_PER_GROUP ||
    normalSleepLowVolume < COMPASS_CONSTANTS.SLEEP_TRAINING_MIN_PER_GROUP
  ) {
    return null;
  }

  const total = lowSleepLowVolume + normalSleepLowVolume;
  const sentence = `You logged lower volume after short-sleep nights on ${lowSleepLowVolume} of ${total} occasions. This is a pattern in your logs, not a cause.`;
  const evidence = `n = ${lowSleepLowVolume} short-sleep vs ${normalSleepLowVolume} normal-sleep low-volume sessions`;

  const firstDate =
    sessions[0].date ??
    dateKeyFromTimestamp(sessions[0].startedAt ?? "") ??
    ctx.today;

  return {
    id: `sleep-training::${ctx.today}`,
    ruleId: "sleep-training",
    module: "sleep",
    sentence,
    evidence,
    importance: 0.7,
    confidence: Math.min(1, total / 16),
    window: {
      from: firstDate,
      to: ctx.today,
    },
  };
}
