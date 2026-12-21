import { COMPASS_CONSTANTS } from "../constants";
import type { CompassDataContext, Finding } from "../types";

export function checkRestBetweenSets(ctx: CompassDataContext): Finding | null {
  // Filter workout.set.logged events in last 28 days
  const cutoff = new Date(new Date(ctx.today).getTime() - 28 * 86_400_000).toISOString();
  const setEvents = ctx.events.filter(
    (e) => e.type === "workout.set.logged" && e.timestamp >= cutoff,
  );

  // Group events by workoutId
  const setsByWorkout = new Map<string, { timestamp: string }[]>();
  for (const e of setEvents) {
    const workoutId = (e.payload as any)?.workoutId;
    if (!workoutId) continue;
    if (!setsByWorkout.has(workoutId)) {
      setsByWorkout.set(workoutId, []);
    }
    setsByWorkout.get(workoutId)!.push({ timestamp: e.timestamp });
  }

  const validGapsSec: number[] = [];

  for (const [, events] of setsByWorkout.entries()) {
    if (events.length < 2) continue;
    // Sort by timestamp
    events.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    // Check if session was logged live (not all events in 5 seconds)
    const span =
      new Date(events[events.length - 1].timestamp).getTime() -
      new Date(events[0].timestamp).getTime();
    if (span < 60_000) continue; // Likely batch/backdated

    for (let i = 1; i < events.length; i++) {
      const gapSec =
        (new Date(events[i].timestamp).getTime() -
          new Date(events[i - 1].timestamp).getTime()) /
        1000;
      // Valid rest gap between 15s and 600s (10 min)
      if (gapSec >= 15 && gapSec <= 600) {
        validGapsSec.push(gapSec);
      }
    }
  }

  if (validGapsSec.length < COMPASS_CONSTANTS.REST_BETWEEN_SETS_MIN_GAPS) {
    return null;
  }

  validGapsSec.sort((a, b) => a - b);
  const mid = Math.floor(validGapsSec.length / 2);
  const medianSec =
    validGapsSec.length % 2 !== 0
      ? validGapsSec[mid]
      : (validGapsSec[mid - 1] + validGapsSec[mid]) / 2;

  const targetSec = ctx.restTargetSeconds || 90;
  const isHigh = medianSec >= targetSec * COMPASS_CONSTANTS.REST_BETWEEN_SETS_UPPER_RATIO;
  const isLow = medianSec <= targetSec * COMPASS_CONSTANTS.REST_BETWEEN_SETS_LOWER_RATIO;

  if (!isHigh && !isLow) {
    return null;
  }

  const formatMinSec = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const medStr = formatMinSec(medianSec);
  const targetStr = formatMinSec(targetSec);
  const sentence = `Rest between sets averaged ${medStr}, compared with your ${targetStr} target.`;
  const evidence = `n = ${validGapsSec.length} sets recorded live, last 28 days`;

  return {
    id: `rest-between-sets::${ctx.today}`,
    ruleId: "rest-between-sets",
    module: "forge",
    sentence,
    evidence,
    importance: 0.65,
    confidence: Math.min(1, validGapsSec.length / 60),
    window: {
      from: cutoff.slice(0, 10),
      to: ctx.today,
    },
  };
}
