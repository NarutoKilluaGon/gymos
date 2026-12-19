import { checkSleepTraining } from "@/services/compass/rules/sleep-training";
import { checkWeightWaistPace } from "@/services/compass/rules/weight-waist-pace";
import { COMPASS_CONSTANTS } from "@/services/compass/constants";
import type { CompassDataContext } from "@/services/compass/types";
import type {
  DailyActivity,
  Measurement,
  NorthStar,
  SleepSession,
  WorkoutSession,
} from "@/types/gymos";
import { addDaysToKey } from "@/utils/date";

function baseContext(overrides?: Partial<CompassDataContext>): CompassDataContext {
  return {
    today: "2026-10-16",
    sessions: [],
    dailyActivities: {},
    events: [],
    measurements: [],
    photos: [],
    supplements: [],
    activePlan: null,
    northStar: null,
    calorieTarget: 2000,
    proteinTarget: 150,
    weightUnit: "kg",
    lengthUnit: "in",
    restTargetSeconds: 90,
    steps: {},
    ...overrides,
  };
}

function goal(overrides: Partial<NorthStar>): NorthStar {
  return {
    title: "Goal",
    why: "",
    lastChangedAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

function waistSeries(paces: number[]): Measurement[] {
  // 28 days, one reading a week.
  return paces.map((value, index) => ({
    id: `m-${index}`,
    type: "waist" as const,
    value,
    unit: "in" as const,
    timestamp: `2026-09-${String(index * 7 + 1).padStart(2, "0")}T10:00:00.000Z`,
  }));
}

describe("weight/waist pace copy", () => {
  it("says 'toward your goal' only when the pace matches the goal direction", () => {
    const ctx = baseContext({
      // 34 → 32.5 over 21 days ≈ -0.5 in/week
      measurements: waistSeries([34, 33.5, 33, 32.5]),
      northStar: goal({ metric: "waist", direction: "down", targetValue: 30, unit: "in" }),
    });

    const finding = checkWeightWaistPace(ctx);

    expect(finding?.sentence).toContain("toward your goal.");
    expect(finding?.sentence).not.toContain("away");
  });

  it("states that the pace is moving away when the goal points the other way", () => {
    const ctx = baseContext({
      measurements: waistSeries([34, 33.5, 33, 32.5]),
      northStar: goal({ metric: "waist", direction: "up", targetValue: 38, unit: "in" }),
    });

    const finding = checkWeightWaistPace(ctx);

    expect(finding?.sentence).toContain("moving away from your target.");
    expect(finding?.sentence).not.toContain("toward your goal");
  });

  it("drops the goal clause when the goal tracks a different metric", () => {
    const ctx = baseContext({
      measurements: waistSeries([34, 33.5, 33, 32.5]),
      northStar: goal({ metric: "weight", direction: "down", targetValue: 75, unit: "kg" }),
    });

    const finding = checkWeightWaistPace(ctx);

    expect(finding?.sentence).toBe(
      "Waist changed at -0.5 in per week over the last 3 weeks.",
    );
  });

  it("reads the legacy goal type when a goal has no direction", () => {
    const ctx = baseContext({
      measurements: waistSeries([34, 33.5, 33, 32.5]),
      northStar: goal({ metric: "waist", goalType: "loseWeight", targetValue: 30, unit: "in" }),
    });

    expect(checkWeightWaistPace(ctx)?.sentence).toContain("toward your goal.");
  });

  it("treats a maintain goal with a small drift as holding", () => {
    const ctx = baseContext({
      measurements: waistSeries([33, 33, 33, 33]),
      northStar: goal({ metric: "waist", direction: "maintain", targetValue: 33, unit: "in" }),
    });

    expect(checkWeightWaistPace(ctx)?.sentence).toContain(
      "holding near your target.",
    );
  });
});

function activity(date: string, sleep?: SleepSession[]): DailyActivity {
  return {
    date,
    water: [],
    workouts: [],
    meals: [],
    sleep: sleep ?? [],
    measurements: [],
    journal: [],
  };
}

function sleepOf(hours: number, nightStart: string): SleepSession {
  const start = new Date(`${nightStart}T23:00:00.000Z`).getTime();

  return {
    id: `sl-${nightStart}`,
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(start + hours * 3_600_000).toISOString(),
  };
}

function volumeSession(date: string, weight: number): WorkoutSession {
  return {
    id: `s-${date}`,
    name: "Push",
    date,
    startedAt: `${date}T10:00:00.000Z`,
    endedAt: `${date}T11:00:00.000Z`,
    exercises: [
      {
        id: `we-${date}`,
        exerciseId: "bench",
        name: "Bench",
        sets: [{ id: `set-${date}`, weight, reps: 10, completed: true }],
      },
    ],
  };
}

/**
 * Four baseline sessions, then alternating low (100) and normal (1000)
 * volume, so every low session is well below its prior four-session
 * average and sits at index >= 4 (the rule needs four sessions of
 * history). The first `shortCount` low sessions follow a 5 h night, the
 * rest an 8 h night.
 */
function sleepContrastContext(
  shortCount: number,
  normalCount: number,
): CompassDataContext {
  const sessions: WorkoutSession[] = [];
  const dailyActivities: Record<string, DailyActivity> = {};
  const lows = shortCount + normalCount;
  let lowIndex = 0;

  for (let i = 0; i < 4 + 2 * lows; i++) {
    const date = addDaysToKey("2026-09-01", i);
    const isLow = i >= 4 && i % 2 === 0;

    sessions.push(volumeSession(date, isLow ? 10 : 100));

    if (isLow) {
      const hours = lowIndex < shortCount ? 5 : 8;
      const night = addDaysToKey(date, -1);
      dailyActivities[night] = activity(night, [sleepOf(hours, night)]);
      lowIndex++;
    }
  }

  return baseContext({ sessions, dailyActivities });
}

describe("sleep/training copy", () => {
  it("stays silent when only the short-sleep side exists", () => {
    expect(checkSleepTraining(sleepContrastContext(4, 0))).toBeNull();
  });

  it("stays silent when only the normal-sleep side exists", () => {
    expect(checkSleepTraining(sleepContrastContext(0, 4))).toBeNull();
  });

  it("reports the contrast in both directions and rules out causation", () => {
    const finding = checkSleepTraining(sleepContrastContext(4, 4));

    expect(finding).not.toBeNull();
    expect(finding?.sentence).toBe(
      "You logged lower volume after short-sleep nights on 4 of 8 occasions. This is a pattern in your logs, not a cause.",
    );
    expect(finding?.evidence).toContain("4 short-sleep vs 4 normal-sleep");
    expect(finding?.sentence.length).toBeLessThanOrEqual(
      COMPASS_CONSTANTS.MAX_SENTENCE_LENGTH,
    );

    const lower = finding!.sentence.toLowerCase();
    for (const word of COMPASS_CONSTANTS.BANNED_CAUSAL_WORDS) {
      expect(lower).not.toContain(word);
    }
  });
});
