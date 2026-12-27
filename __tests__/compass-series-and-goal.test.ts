import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  measurementPoints,
  periodStartKey,
  startOfISOWeekKey,
  weeklySessionPoints,
  weeklyVolumePoints,
  withinPeriod,
} from "@/services/compass/series";
import { loadCompassDataContext } from "@/services/compass/engine";
import { computeCompassStats } from "@/services/compass/stats";
import {
  dismissFindingAction,
  getCompassState,
  markFindingShown,
} from "@/services/compass/state";
import { addMeal } from "@/storage/repositories/meals";
import { addMeasurement } from "@/storage/repositories/measurements";
import type { CompassDataContext } from "@/services/compass/types";
import type { DailyActivity, Measurement, WorkoutSession } from "@/types/gymos";
import { addDaysToKey } from "@/utils/date";

function session(
  date: string,
  weightKg: number,
  reps: number,
): WorkoutSession {
  return {
    id: `s-${date}-${weightKg}`,
    name: "Push",
    date,
    startedAt: `${date}T10:00:00.000Z`,
    endedAt: `${date}T11:00:00.000Z`,
    exercises: [
      {
        id: `we-${date}`,
        exerciseId: "bench",
        name: "Bench",
        sets: [{ id: `set-${date}`, weight: weightKg, reps, completed: true }],
      },
    ],
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("Compass chart series", () => {
  it("groups sessions into ISO weeks, ascending, ignoring open sessions", () => {
    const sessions = [
      session("2026-10-14", 100, 5), // Wed, week of 2026-10-12
      session("2026-10-13", 100, 5), // Tue, same week
      session("2026-10-05", 100, 5), // Mon, week of 2026-10-05
      { ...session("2026-10-15", 100, 5), endedAt: undefined }, // open
    ];

    expect(startOfISOWeekKey("2026-10-14")).toBe("2026-10-12");
    expect(startOfISOWeekKey("2026-10-05")).toBe("2026-10-05");

    expect(weeklySessionPoints(sessions, "2026-10-16", "all")).toEqual([
      { date: "2026-10-05", value: 1 },
      { date: "2026-10-12", value: 2 },
    ]);
  });

  it("respects the period selector", () => {
    const sessions = [
      session("2026-09-20", 100, 5),
      session("2026-10-14", 100, 5),
    ];

    expect(periodStartKey("2026-10-16", "7d")).toBe("2026-10-10");
    expect(periodStartKey("2026-10-16", "all")).toBeNull();

    expect(weeklySessionPoints(sessions, "2026-10-16", "7d")).toEqual([
      { date: "2026-10-12", value: 1 },
    ]);
  });

  it("has a 90-day window of its own", () => {
    expect(periodStartKey("2026-10-16", "90d")).toBe("2026-07-19");

    const points = [
      { date: "2026-07-01", value: 1 },
      { date: "2026-08-17", value: 2 },
      { date: "2026-10-01", value: 3 },
    ];

    expect(withinPeriod(points, "2026-10-16", "90d").map((p) => p.date)).toEqual([
      "2026-08-17",
      "2026-10-01",
    ]);
    expect(withinPeriod(points, "2026-10-16", "30d").map((p) => p.date)).toEqual([
      "2026-10-01",
    ]);
    expect(withinPeriod(points, "2026-10-16", "all")).toHaveLength(3);
  });

  it("sums real session volume per week instead of a non-existent field", () => {
    const sessions = [
      session("2026-10-13", 100, 5), // 500 kg
      session("2026-10-14", 80, 5), // 400 kg
      session("2026-10-06", 60, 10), // 600 kg
    ];

    // 900 kg in the later week, 600 kg in the earlier one.
    expect(weeklyVolumePoints(sessions, "2026-10-16", "all", "kg")).toEqual([
      { date: "2026-10-05", value: 600 },
      { date: "2026-10-12", value: 900 },
    ]);
  });

  it("converts weekly volume into the user's unit", () => {
    const sessions = [session("2026-10-13", 100, 10)]; // 1000 kg

    const [point] = weeklyVolumePoints(sessions, "2026-10-16", "all", "lb");

    expect(point.value).toBe(Math.round(1000 * 2.2046226218));
  });

  it("returns one chronological point per measurement of the requested type", () => {
    const measurements: Measurement[] = [
      {
        id: "2",
        type: "waist",
        value: 22,
        unit: "in",
        timestamp: "2026-10-15T18:00:00.000Z",
      },
      {
        id: "1",
        type: "waist",
        value: 23,
        unit: "in",
        timestamp: "2026-10-01T18:00:00.000Z",
      },
      {
        id: "3",
        type: "weight",
        value: 80,
        unit: "kg",
        timestamp: "2026-10-10T18:00:00.000Z",
      },
    ];

    expect(measurementPoints(measurements, "waist")).toEqual([
      { date: "2026-10-01", value: 23, unit: "in" },
      { date: "2026-10-15", value: 22, unit: "in" },
    ]);
  });
});

describe("Compass period stats", () => {
  it("counts sessions inside the 90-day window but not the 30-day one", () => {
    const ctx: CompassDataContext = {
      today: "2026-10-16",
      sessions: [session("2026-08-17", 100, 5), session("2026-10-14", 100, 5)],
      dailyActivities: {},
      events: [],
      measurements: [],
      photos: [],
      supplements: [],
      steps: {},
      calorieTarget: 2000,
      proteinTarget: 150,
      weightUnit: "kg",
      lengthUnit: "in",
      restTargetSeconds: 90,
    };

    expect(computeCompassStats(ctx, "30d").sessions.value).toBe(1);
    expect(computeCompassStats(ctx, "90d").sessions.value).toBe(2);
  });

  it("reports calorie adherence as a share of logged days, with its n", () => {
    const dailyActivities: Record<string, DailyActivity> = {};

    for (let daysAgo = 0; daysAgo < 7; daysAgo++) {
      const key = addDaysToKey("2026-10-16", -daysAgo);
      dailyActivities[key] = {
        date: key,
        water: [],
        workouts: [],
        meals: [
          {
            id: `m-${key}`,
            name: "Rice",
            timestamp: `${key}T12:00:00.000Z`,
            // Six days within 10% of 2000 kcal, one 20% over.
            calories: daysAgo === 0 ? 2400 : 2000,
            protein: 100,
          },
        ],
        sleep: [],
        measurements: [],
        journal: [],
      };
    }

    const ctx: CompassDataContext = {
      today: "2026-10-16",
      sessions: [],
      dailyActivities,
      events: [],
      measurements: [],
      photos: [],
      supplements: [],
      steps: {},
      calorieTarget: 2000,
      proteinTarget: 150,
      weightUnit: "kg",
      lengthUnit: "in",
      restTargetSeconds: 90,
    };

    const stats = computeCompassStats(ctx, "7d");

    expect(stats.calorieAdherence.value).toBe(86);
    expect(stats.calorieAdherence.formatted).toBe("86%");
    expect(stats.calorieAdherence.n).toBe(7);
  });
});

describe("Compass data context", () => {
  it("folds meals from their own store into the day they were eaten", async () => {
    const meal = await addMeal("Oats", { calories: 400, protein: 20 });

    const context = await loadCompassDataContext();
    const day = await findDayWithMeal(meal.timestamp);

    expect(context.dailyActivities[day]?.meals.map((m) => m.id)).toEqual([
      meal.id,
    ]);

    const stats = computeCompassStats({ ...context, today: day }, "7d");
    expect(stats.avgProtein.formatted).toBe("20g");
    expect(stats.daysOnTarget.value).toBe(0);
  });

  it("counts a meal logged through the repository in the calorie target", async () => {
    const before = await loadCompassDataContext();
    const meal = await addMeal("Rice", { calories: before.calorieTarget });

    const context = await loadCompassDataContext();
    const day = await findDayWithMeal(meal.timestamp);
    const stats = computeCompassStats({ ...context, today: day }, "7d");

    expect(stats.daysOnTarget.value).toBe(1);
  });

  it("keeps a single waist reading available as its own series", async () => {
    await addMeasurement({ type: "waist", value: 22, unit: "in" });

    const context = await loadCompassDataContext();
    const points = measurementPoints(context.measurements, "waist");

    expect(points.length).toBe(1);
    expect(points[0].value).toBe(22);
  });
});

describe("Compass finding state", () => {
  it("keeps concurrent marks and dismissals", async () => {
    await Promise.all([
      markFindingShown("finding-a"),
      markFindingShown("finding-b"),
      dismissFindingAction("finding-c"),
    ]);

    const state = await getCompassState();

    expect(Object.keys(state.shownAt).sort()).toEqual(["finding-a", "finding-b"]);
    expect(state.dismissedAt["finding-c"]).toBeDefined();
  });
});

async function findDayWithMeal(timestamp: string): Promise<string> {
  // Mirror the app's local-day grouping rather than assuming UTC.
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${date.getFullYear()}-${month}-${day}`;
}
