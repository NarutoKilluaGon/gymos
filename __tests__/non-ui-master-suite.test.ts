import {
  computeAdaptiveTdee,
  computeEmaWeights,
  extraStepBonusKcal,
} from "@/services/nourish/adaptive-tdee";
import { bodyweightFactorForExercise, loadKg, sessionVolumeKg } from "@/services/forge/load";
import { evaluateBackdatePolicy } from "@/storage/repositories/account";
import { isQuietHours, planDailyNudges } from "@/services/nudges";
import { computeTrainingArchetype } from "@/services/compass/archetype";
import { ALL_COMPASS_RULES } from "@/services/compass/rules";
import { checkIntegrityAndBlindspots } from "@/services/compass/rules/integrity-and-blindspots";
import { checkPlanChurnScore } from "@/services/compass/rules/plan-churn-score";
import { checkWeekendMacroDrift } from "@/services/compass/rules/weekend-macro-drift";
import { checkSleepStrengthDelta } from "@/services/compass/rules/sleep-strength-delta";
import { checkHydrationPerformance } from "@/services/compass/rules/hydration-performance";
import { checkPriorityMuscleAudit } from "@/services/compass/rules/priority-muscle-audit";
import { checkCardioInterference } from "@/services/compass/rules/cardio-interference";
import { checkPhasePacing } from "@/services/compass/rules/phase-pacing";
import { buildSeasonWrap } from "@/services/season-wrap";
import { GUIDE_BRIEFS } from "@/data/guides";
import type { CompassDataContext } from "@/services/compass/types";
import type { WorkoutSession } from "@/types/gymos";

function baseCtx(overrides: Partial<CompassDataContext> = {}): CompassDataContext {
  return {
    today: "2026-12-23",
    sessions: [],
    dailyActivities: {},
    events: [],
    measurements: [],
    photos: [],
    supplements: [],
    steps: {},
    activePlan: null,
    northStar: null,
    calorieTarget: 2200,
    proteinTarget: 140,
    weightUnit: "kg",
    lengthUnit: "cm",
    restTargetSeconds: 90,
    ...overrides,
  };
}

function makeSession(
  id: string,
  date: string,
  volWeight = 60,
  exerciseName = "Bench Press",
  extra: Partial<WorkoutSession> = {},
): WorkoutSession {
  return {
    id,
    name: "Push",
    startedAt: `${date}T10:00:00.000Z`,
    endedAt: `${date}T11:00:00.000Z`,
    date,
    exercises: [
      {
        id: `ex-${id}`,
        exerciseId: `eid-${exerciseName.toLowerCase()}`,
        name: exerciseName,
        sets: [
          { id: `s1-${id}`, weight: volWeight, reps: 10, unit: "kg", completed: true },
          { id: `s2-${id}`, weight: volWeight, reps: 10, unit: "kg", completed: true },
        ],
      },
    ],
    ...extra,
  };
}

describe("adaptive-tdee", () => {
  it("only counts bonus kcal for steps ABOVE declared baseline band", () => {
    expect(extraStepBonusKcal({ steps: 5000, baselineBand: "normal", weightKg: 70 })).toBe(0);
    expect(extraStepBonusKcal({ steps: 10500, baselineBand: "normal", weightKg: 70 })).toBeGreaterThan(100);
    expect(extraStepBonusKcal({ steps: 10500, baselineBand: "onFeet", weightKg: 70 })).toBe(0);
  });

  it("smooths scale weight via EMA and unlocks adaptive maintenance at >=10 food days & >=6 weigh-ins over >=14 days", () => {
    const locked = computeAdaptiveTdee({
      intakes: [{ key: "2026-12-01", kcal: 2200 }],
      weights: [{ key: "2026-12-01", kg: 70 }],
    });
    expect(locked.ready).toBe(false);

    const intakes = Array.from({ length: 14 }, (_, i) => ({
      key: `2026-12-${String(i + 1).padStart(2, "0")}`,
      kcal: 2400,
    }));
    const weights = [1, 3, 6, 9, 12, 16].map((day) => ({
      key: `2026-12-${String(day).padStart(2, "0")}`,
      kg: 70,
    }));
    expect(computeEmaWeights(weights)).toHaveLength(6);
    const unlocked = computeAdaptiveTdee({ intakes, weights });
    expect(unlocked.ready).toBe(true);
    if (unlocked.ready) {
      expect(unlocked.maintenanceKcal).toBeCloseTo(2400, -1);
    }
  });
});

describe("backdate policy", () => {
  it("blocks future dates and dates older than 14 days", () => {
    expect(evaluateBackdatePolicy("2026-12-25", "2026-12-23", "2026-12-01").allowed).toBe(false);
    expect(evaluateBackdatePolicy("2026-12-01", "2026-12-23", "2026-11-01").allowed).toBe(false);
  });

  it("allows pre-signup dates within 14d for history without streak credit", () => {
    const res = evaluateBackdatePolicy("2026-12-18", "2026-12-23", "2026-12-20");
    expect(res.allowed).toBe(true);
    expect(res.countsForStreak).toBe(false);
  });

  it("allows valid post-signup dates with streak credit", () => {
    const res = evaluateBackdatePolicy("2026-12-21", "2026-12-23", "2026-12-20");
    expect(res.allowed).toBe(true);
    expect(res.countsForStreak).toBe(true);
  });
});

describe("bodyweight volume scaling", () => {
  it("scales floor-core lifts to 0x bodyweight and push-ups to 0.65x", () => {
    expect(bodyweightFactorForExercise("Crunch")).toBe(0);
    expect(bodyweightFactorForExercise("Plank")).toBe(0);
    expect(bodyweightFactorForExercise("Push-up")).toBe(0.65);
    expect(bodyweightFactorForExercise("Pull-up")).toBe(1);
    expect(loadKg({ bodyweightKg: 61 }, { bodyweight: true, name: "Crunch" }, { id: "1", reps: 10, weight: 0, completed: true })).toBe(0);
    expect(loadKg({ bodyweightKg: 61 }, { bodyweight: true, name: "Crunch" }, { id: "2", reps: 4, weight: 5, completed: true })).toBe(5);
    // Unnamed legacy signature keeps 100% bodyweight
    expect(loadKg({ bodyweightKg: 80 }, { bodyweight: true }, { id: "3", reps: 5, weight: 10, completed: true })).toBe(90);
  });

  it("gives Crunch session realistic volume instead of 1362 kg", () => {
    const s = makeSession("c1", "2026-12-22", 0, "Crunch", { bodyweightKg: 61 });
    s.exercises[0]!.bodyweight = true;
    expect(sessionVolumeKg(s)).toBe(0);
  });
});

describe("nudges", () => {
  it("suppresses nudges during quiet hours and caps at 2 per day", () => {
    expect(isQuietHours(23)).toBe(true);
    expect(isQuietHours(3)).toBe(true);
    expect(isQuietHours(14)).toBe(false);

    expect(
      planDailyNudges({
        hour: 23,
        proteinEatenG: 50,
        proteinTargetG: 150,
        mealsLoggedToday: 1,
        workoutsLast7Days: 1,
        plannedWorkoutsPerWeek: 4,
        daysSinceLastWeighIn: 5,
        streakDays: 5,
        todayActive: false,
      }),
    ).toEqual([]);

    const evening = planDailyNudges({
      hour: 19,
      proteinEatenG: 50,
      proteinTargetG: 150,
      mealsLoggedToday: 1,
      workoutsLast7Days: 1,
      plannedWorkoutsPerWeek: 4,
      daysSinceLastWeighIn: 5,
      streakDays: 5,
      todayActive: false,
    });
    expect(evening.length).toBe(2);
    expect(evening[0]!.kind).toBe("protein_gap");
    expect(evening[1]!.kind).toBe("workout_target");
  });
});

describe("compass 20 rules & archetype", () => {
  it("registers exactly 20 deterministic rules", () => {
    expect(ALL_COMPASS_RULES.length).toBe(20);
  });

  it("flags outlier meals > 5000 kcal", () => {
    const finding = checkIntegrityAndBlindspots(
      baseCtx({
        events: [
          {
            id: "e1",
            type: "meal.logged",
            timestamp: "2026-12-22T12:00:00.000Z",
            payload: { mealId: "m1", name: "paneer curry", calories: 65454 },
          },
        ],
      }),
    );
    expect(finding?.ruleId).toBe("integrity-and-blindspots");
  });

  it("flags plan churn and classifies frequent tinkerer", () => {
    const events = [1, 2, 3, 4, 5].map((n) => ({
      id: `p${n}`,
      type: "plan.day.edited" as const,
      timestamp: `2026-12-1${n}T10:00:00.000Z`,
      payload: { planId: "p1", dayId: "d1", name: "Push" },
    }));
    const sessions = [10, 12, 14, 16, 18].map((d, i) =>
      makeSession(`s${i}`, `2026-12-${d}`),
    );
    const ctx = baseCtx({ events, sessions });
    expect(checkPlanChurnScore(ctx)?.ruleId).toBe("plan-churn-score");
    expect(computeTrainingArchetype(ctx).id).toBe("tinkerer");
  });

  it("computes phase pacing, priority muscle audit, cardio interference, sleep/hydration deltas, and weekend drift", () => {
    const phase = checkPhasePacing(
      baseCtx({
        events: [
          {
            id: "ph1",
            type: "phase.created",
            timestamp: "2026-12-01T10:00:00.000Z",
            payload: {
              phaseId: "blk1",
              domain: "forge",
              title: "Chest block",
              startDate: "2026-12-01",
              endDate: "2027-01-15",
            },
          },
        ],
      }),
    );
    expect(phase?.ruleId).toBe("phase-pacing");

    const audit = checkPriorityMuscleAudit(
      baseCtx({
        northStar: { title: "Bigger chest", why: "", lastChangedAt: "2026-12-01" },
        sessions: [1, 2, 3, 4, 5, 6].map((d) =>
          makeSession(`l${d}`, `2026-12-1${d}`, 60, "Back Squat"),
        ),
      }),
    );
    expect(audit?.ruleId).toBe("priority-muscle-audit");

    const interference = checkCardioInterference(
      baseCtx({
        sessions: [1, 2].map((d) =>
          makeSession(`ci${d}`, `2026-12-1${d}`, 80, "Back Squat", {
            cardio: [
              {
                id: `c${d}`,
                activity: "running",
                durationMin: 40,
                loggedAt: `2026-12-1${d}T11:30:00.000Z`,
              },
            ],
          }),
        ),
      }),
    );
    expect(interference?.ruleId).toBe("cardio-interference");

    const sleepCtx = baseCtx({
      sessions: [
        makeSession("ss1", "2026-12-01", 40),
        makeSession("ss2", "2026-12-03", 42),
        makeSession("ss3", "2026-12-05", 41),
        makeSession("sf1", "2026-12-07", 70),
        makeSession("sf2", "2026-12-09", 72),
        makeSession("sf3", "2026-12-11", 71),
      ],
      dailyActivities: {
        "2026-12-01": { date: "2026-12-01", water: [{ id: "w1", amountMl: 1000, timestamp: "" }], workouts: [], meals: [], sleep: [{ id: "sl1", startedAt: "2026-12-01T01:00:00Z", endedAt: "2026-12-01T06:00:00Z" }], measurements: [], journal: [] },
        "2026-12-03": { date: "2026-12-03", water: [{ id: "w2", amountMl: 1000, timestamp: "" }], workouts: [], meals: [], sleep: [{ id: "sl2", startedAt: "2026-12-03T01:00:00Z", endedAt: "2026-12-03T06:00:00Z" }], measurements: [], journal: [] },
        "2026-12-05": { date: "2026-12-05", water: [{ id: "w3", amountMl: 1000, timestamp: "" }], workouts: [], meals: [], sleep: [{ id: "sl3", startedAt: "2026-12-05T01:00:00Z", endedAt: "2026-12-05T06:00:00Z" }], measurements: [], journal: [] },
        "2026-12-07": { date: "2026-12-07", water: [{ id: "w4", amountMl: 3000, timestamp: "" }], workouts: [], meals: [], sleep: [{ id: "sl4", startedAt: "2026-12-07T00:00:00Z", endedAt: "2026-12-07T08:30:00Z" }], measurements: [], journal: [] },
        "2026-12-09": { date: "2026-12-09", water: [{ id: "w5", amountMl: 3000, timestamp: "" }], workouts: [], meals: [], sleep: [{ id: "sl5", startedAt: "2026-12-09T00:00:00Z", endedAt: "2026-12-09T08:30:00Z" }], measurements: [], journal: [] },
        "2026-12-11": { date: "2026-12-11", water: [{ id: "w6", amountMl: 3000, timestamp: "" }], workouts: [], meals: [], sleep: [{ id: "sl6", startedAt: "2026-12-11T00:00:00Z", endedAt: "2026-12-11T08:30:00Z" }], measurements: [], journal: [] },
      },
    });
    expect(checkSleepStrengthDelta(sleepCtx)?.ruleId).toBe("sleep-strength-delta");
    expect(checkHydrationPerformance(sleepCtx)?.ruleId).toBe("hydration-performance");

    const wdEvents = [
      // Weekdays (Dec 1-4, 7-8)
      "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08",
    ].map((d, i) => ({
      id: `wd${i}`,
      type: "meal.logged" as const,
      timestamp: `${d}T12:00:00.000Z`,
      payload: { mealId: `m${i}`, name: "Lunch", calories: 1900 },
    }));
    const weEvents = ["2026-12-05", "2026-12-06", "2026-12-12"].map((d, i) => ({
      id: `we${i}`,
      type: "meal.logged" as const,
      timestamp: `${d}T12:00:00.000Z`,
      payload: { mealId: `mw${i}`, name: "Dinner", calories: 2700 },
    }));
    expect(checkWeekendMacroDrift(baseCtx({ events: [...wdEvents, ...weEvents] }))?.ruleId).toBe("weekend-macro-drift");
  });
});

describe("season wrap & offline guides", () => {
  it("builds a local 90-day wrap summary and validates all guide briefs", () => {
    const wrap = buildSeasonWrap({
      sessions: [makeSession("w1", "2026-12-10", 60, "Bench Press")],
      photos: [
        { id: "p1", uri: "file://a.jpg", date: "2026-11-01", timestamp: "2026-11-01T10:00:00Z", kind: "front" },
        { id: "p2", uri: "file://b.jpg", date: "2026-12-20", timestamp: "2026-12-20T10:00:00Z", kind: "front" },
      ],
      fromDate: "2026-10-01",
      toDate: "2026-12-23",
      periodLabel: "Last 90 days",
    });
    expect(wrap.workoutCount).toBe(1);
    expect(wrap.photoCount).toBe(2);
    expect(wrap.signatureExercise).toBe("Bench Press");
    expect(wrap.firstPhoto?.id).toBe("p1");
    expect(wrap.latestPhoto?.id).toBe("p2");

    expect(GUIDE_BRIEFS.length).toBeGreaterThanOrEqual(8);
    for (const g of GUIDE_BRIEFS) {
      expect(g.bullets).toHaveLength(3);
      expect(g.reference.doiOrUrl.startsWith("https://")).toBe(true);
    }
  });
});
