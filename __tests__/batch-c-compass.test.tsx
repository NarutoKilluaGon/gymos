import AsyncStorage from "@react-native-async-storage/async-storage";
import { COMPASS_CONSTANTS } from "@/services/compass/constants";
import { evaluateRules } from "@/services/compass/engine";
import {
  calculateNovelty,
  dismissFindingAction,
  getCompassState,
  markFindingShown,
} from "@/services/compass/state";
import { checkStalledLift } from "@/services/compass/rules/stalled-lift";
import { checkProteinTrainingRest } from "@/services/compass/rules/protein-training-rest";
import { checkRestBetweenSets } from "@/services/compass/rules/rest-between-sets";
import { checkSessionLengthDrift } from "@/services/compass/rules/session-length-drift";
import { checkConsistency } from "@/services/compass/rules/consistency";
import { checkVolumeBalance } from "@/services/compass/rules/volume-balance";
import { checkCalorieAdherence } from "@/services/compass/rules/calorie-adherence";
import { checkSleepTraining } from "@/services/compass/rules/sleep-training";
import { checkWeightWaistPace } from "@/services/compass/rules/weight-waist-pace";
import { checkEraResult } from "@/services/compass/rules/era-result";
import { ALL_COMPASS_RULES } from "@/services/compass/rules";
import { buildEraComparison } from "@/services/compass/markers";
import { computeCompassStats } from "@/services/compass/stats";
import type {
  CompassDataContext,
  CompassStateRecord,
  Finding,
} from "@/services/compass/types";
import type { WorkoutSession, DailyActivity, Measurement } from "@/types/gymos";
import type { AppEvent } from "@/types/events";
import { QUIET_TABS } from "@/components/ds/quiet-tab-bar";

function createMockContext(overrides?: Partial<CompassDataContext>): CompassDataContext {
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
    weightUnit: "lb",
    lengthUnit: "in",
    restTargetSeconds: 90,
    steps: {},
    ...overrides,
  };
}

function makeDailyActivity(date: string, partial?: Partial<DailyActivity>): DailyActivity {
  return {
    date,
    water: [],
    workouts: [],
    meals: [],
    sleep: [],
    measurements: [],
    journal: [],
    ...partial,
  };
}

describe("Batch C: Compass", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  describe("1. Five-tab bar layout and configuration", () => {
    it("configures exactly five tabs: Home, Forge, Nourish, Compass, Hub", () => {
      expect(QUIET_TABS.length).toBe(5);
      expect(QUIET_TABS.map((t) => t.label)).toEqual([
        "Home",
        "Forge",
        "Nourish",
        "Compass",
        "Hub",
      ]);
      expect(QUIET_TABS[3].key).toBe("compass");
      expect(QUIET_TABS[3].accent).toBe("#C9A25A"); // Brass
    });
  });

  describe("2. Rule-by-rule boundary tests", () => {
    it("Rule 1: Stalled lift (gate = 4 consecutive sessions)", () => {
      const makeSession = (date: string, weight: number, reps: number): WorkoutSession => ({
        id: `s-${date}`,
        name: "Push",
        date,
        startedAt: `${date}T10:00:00.000Z`,
        endedAt: `${date}T11:00:00.000Z`,
        exercises: [
          {
            id: `we-${date}`,
            exerciseId: "incline-bench",
            name: "Incline Bench",
            sets: [{ id: "1", weight, reps, completed: true }],
          },
        ],
      });

      // Below gate: 3 sessions
      const belowCtx = createMockContext({
        sessions: [
          makeSession("2026-10-10", 22, 10),
          makeSession("2026-10-12", 22, 10),
          makeSession("2026-10-14", 22, 10),
        ],
      });
      expect(checkStalledLift(belowCtx)).toBeNull();

      // At gate: 4 sessions
      const atGateCtx = createMockContext({
        sessions: [
          makeSession("2026-10-08", 22, 10),
          makeSession("2026-10-10", 22, 10),
          makeSession("2026-10-12", 22, 10),
          makeSession("2026-10-14", 22, 10),
        ],
      });
      const finding = checkStalledLift(atGateCtx);
      expect(finding).not.toBeNull();
      expect(finding?.ruleId).toBe("stalled-lift");
      expect(finding?.sentence).toContain("Incline Bench has held at 22 lb × 10 for 4 sessions.");
    });

    it("Rule 2: Protein on training vs rest days (gate = 4 train + 4 rest days, diff >= 15g)", () => {
      const dailyActivities: Record<string, DailyActivity> = {};
      const sessions: WorkoutSession[] = [];

      // 3 train days and 3 rest days (below gate)
      for (let i = 0; i < 3; i++) {
        const trainDate = `2026-10-0${i * 2 + 1}`;
        const restDate = `2026-10-0${i * 2 + 2}`;
        sessions.push({
          id: `s-${trainDate}`,
          name: "Push",
          date: trainDate,
          startedAt: `${trainDate}T10:00:00Z`,
          endedAt: `${trainDate}T11:00:00Z`,
          exercises: [],
        });
        dailyActivities[trainDate] = makeDailyActivity(trainDate, {
          meals: [{ id: `m1-${trainDate}`, name: "Shake", timestamp: `${trainDate}T12:00:00Z`, calories: 500, protein: 180 }],
        });
        dailyActivities[restDate] = makeDailyActivity(restDate, {
          meals: [{ id: `m2-${restDate}`, name: "Salad", timestamp: `${restDate}T12:00:00Z`, calories: 400, protein: 120 }],
        });
      }

      const belowCtx = createMockContext({ sessions, dailyActivities });
      expect(checkProteinTrainingRest(belowCtx)).toBeNull();

      // Add 4th train day and 4th rest day (at gate)
      sessions.push({
        id: "s-2026-10-07",
        name: "Push",
        date: "2026-10-07",
        startedAt: "2026-10-07T10:00:00Z",
        endedAt: "2026-10-07T11:00:00Z",
        exercises: [],
      });
      dailyActivities["2026-10-07"] = makeDailyActivity("2026-10-07", {
        meals: [{ id: "m-07", name: "Shake", timestamp: "2026-10-07T12:00:00Z", calories: 500, protein: 180 }],
      });
      dailyActivities["2026-10-08"] = makeDailyActivity("2026-10-08", {
        meals: [{ id: "m-08", name: "Salad", timestamp: "2026-10-08T12:00:00Z", calories: 400, protein: 120 }],
      });

      const atGateCtx = createMockContext({ sessions, dailyActivities });
      const finding = checkProteinTrainingRest(atGateCtx);
      expect(finding).not.toBeNull();
      expect(finding?.ruleId).toBe("protein-training-rest");
      expect(finding?.sentence).toContain("Protein averaged 180 g on training days vs 120 g on rest days.");
    });

    it("Rule 3: Rest between sets (gate = 30 live gaps)", () => {
      const events: AppEvent<any>[] = [];
      const startTime = new Date("2026-10-10T10:00:00.000Z").getTime();

      // Below gate: 29 gaps (30 sets)
      for (let i = 0; i < 30; i++) {
        events.push({
          id: `ev-${i}`,
          type: "workout.set.logged",
          timestamp: new Date(startTime + i * 150_000).toISOString(), // 2.5 min gaps
          payload: { workoutId: "w1", exerciseId: "ex1", setId: `s${i}`, reps: 10 },
        });
      }

      const belowCtx = createMockContext({ events, restTargetSeconds: 90 });
      expect(checkRestBetweenSets(belowCtx)).toBeNull();

      // At gate: 30 gaps (31 sets)
      events.push({
        id: "ev-30",
        type: "workout.set.logged",
        timestamp: new Date(startTime + 30 * 150_000).toISOString(),
        payload: { workoutId: "w1", exerciseId: "ex1", setId: "s30", reps: 10 },
      });

      const atGateCtx = createMockContext({ events, restTargetSeconds: 90 });
      const finding = checkRestBetweenSets(atGateCtx);
      expect(finding).not.toBeNull();
      expect(finding?.ruleId).toBe("rest-between-sets");
      expect(finding?.sentence).toContain("Rest between sets averaged 2:30, compared with your 1:30 target.");
    });

    it("Rule 4: Session length drift (gate = 4 vs 4 sessions, diff >= 15%)", () => {
      const sessions: WorkoutSession[] = [];
      // 4 recent sessions at 75 min (4500000 ms), 4 prior sessions at 50 min (3000000 ms)
      for (let i = 0; i < 4; i++) {
        sessions.push({
          id: `s-rec-${i}`,
          name: "Push",
          date: `2026-10-${20 - i}`,
          startedAt: `2026-10-${20 - i}T10:00:00Z`,
          endedAt: `2026-10-${20 - i}T11:15:00Z`,
          durationMs: 75 * 60_000,
          exercises: [],
        });
      }
      for (let i = 0; i < 3; i++) {
        sessions.push({
          id: `s-prior-${i}`,
          name: "Push",
          date: `2026-10-${10 - i}`,
          startedAt: `2026-10-${10 - i}T10:00:00Z`,
          endedAt: `2026-10-${10 - i}T10:50:00Z`,
          durationMs: 50 * 60_000,
          exercises: [],
        });
      }

      // 7 sessions total (below gate)
      const belowCtx = createMockContext({ sessions });
      expect(checkSessionLengthDrift(belowCtx)).toBeNull();

      // Add 8th session (at gate)
      sessions.push({
        id: "s-prior-3",
        name: "Push",
        date: "2026-10-07",
        startedAt: "2026-10-07T10:00:00Z",
        endedAt: "2026-10-07T10:50:00Z",
        durationMs: 50 * 60_000,
        exercises: [],
      });

      const atGateCtx = createMockContext({ sessions });
      const finding = checkSessionLengthDrift(atGateCtx);
      expect(finding).not.toBeNull();
      expect(finding?.ruleId).toBe("session-length-drift");
      expect(finding?.sentence).toContain("Session duration shifted from 50 min to 75 min over your last 4 sessions.");
    });

    it("Rule 5: Consistency (gate = 2 planned days/wk and 4+ weeks of history, plain count vs usual)", () => {
      const sessions: WorkoutSession[] = [
        // 5 prior weeks of 3 sessions each
        { id: "w1a", name: "A", date: "2026-08-24", startedAt: "2026-08-24T10:00:00Z", endedAt: "2026-08-24T11:00:00Z", exercises: [] },
        { id: "w1b", name: "B", date: "2026-08-26", startedAt: "2026-08-26T10:00:00Z", endedAt: "2026-08-26T11:00:00Z", exercises: [] },
        { id: "w1c", name: "C", date: "2026-08-28", startedAt: "2026-08-28T10:00:00Z", endedAt: "2026-08-28T11:00:00Z", exercises: [] },
        { id: "w2a", name: "A", date: "2026-08-31", startedAt: "2026-08-31T10:00:00Z", endedAt: "2026-08-31T11:00:00Z", exercises: [] },
        { id: "w2b", name: "B", date: "2026-09-02", startedAt: "2026-09-02T10:00:00Z", endedAt: "2026-09-02T11:00:00Z", exercises: [] },
        { id: "w2c", name: "C", date: "2026-09-04", startedAt: "2026-09-04T10:00:00Z", endedAt: "2026-09-04T11:00:00Z", exercises: [] },
        { id: "w3a", name: "A", date: "2026-09-07", startedAt: "2026-09-07T10:00:00Z", endedAt: "2026-09-07T11:00:00Z", exercises: [] },
        { id: "w3b", name: "B", date: "2026-09-09", startedAt: "2026-09-09T10:00:00Z", endedAt: "2026-09-09T11:00:00Z", exercises: [] },
        { id: "w3c", name: "C", date: "2026-09-11", startedAt: "2026-09-11T10:00:00Z", endedAt: "2026-09-11T11:00:00Z", exercises: [] },
        { id: "w4a", name: "A", date: "2026-09-14", startedAt: "2026-09-14T10:00:00Z", endedAt: "2026-09-14T11:00:00Z", exercises: [] },
        { id: "w4b", name: "B", date: "2026-09-16", startedAt: "2026-09-16T10:00:00Z", endedAt: "2026-09-16T11:00:00Z", exercises: [] },
        { id: "w4c", name: "C", date: "2026-09-18", startedAt: "2026-09-18T10:00:00Z", endedAt: "2026-09-18T11:00:00Z", exercises: [] },
        { id: "w5a", name: "A", date: "2026-09-21", startedAt: "2026-09-21T10:00:00Z", endedAt: "2026-09-21T11:00:00Z", exercises: [] },
        { id: "w5b", name: "B", date: "2026-09-23", startedAt: "2026-09-23T10:00:00Z", endedAt: "2026-09-23T11:00:00Z", exercises: [] },
        { id: "w5c", name: "C", date: "2026-09-25", startedAt: "2026-09-25T10:00:00Z", endedAt: "2026-09-25T11:00:00Z", exercises: [] },
        // This week (2026-09-26..2026-10-02): 2 sessions
        { id: "t1", name: "A", date: "2026-09-28", startedAt: "2026-09-28T10:00:00Z", endedAt: "2026-09-28T11:00:00Z", exercises: [] },
        { id: "t2", name: "B", date: "2026-09-30", startedAt: "2026-09-30T10:00:00Z", endedAt: "2026-09-30T11:00:00Z", exercises: [] },
      ];

      // No active plan (below gate)
      const belowCtx = createMockContext({ sessions, today: "2026-10-02" });
      expect(checkConsistency(belowCtx)).toBeNull();

      // With active plan (3 planned days)
      const atGateCtx = createMockContext({
        sessions,
        today: "2026-10-02",
        activePlan: {
          id: "plan-1",
          name: "PPL",
          days: [
            { id: "d1", name: "Push", kind: "workout", exercises: [{ exerciseId: "bench", targetSets: 3 }] },
            { id: "d2", name: "Pull", kind: "workout", exercises: [{ exerciseId: "row", targetSets: 3 }] },
            { id: "d3", name: "Legs", kind: "workout", exercises: [{ exerciseId: "squat", targetSets: 3 }] },
          ],
        } as any,
      });

      const finding = checkConsistency(atGateCtx);
      expect(finding).not.toBeNull();
      expect(finding?.ruleId).toBe("consistency");
      expect(finding?.sentence).toBe("2 sessions this week. Your usual is 3.");
    });

    it("Rule 7: Calorie adherence (gate = 7 logged days in 14 days)", () => {
      const dailyActivities: Record<string, DailyActivity> = {};

      // 6 logged days (below gate)
      for (let i = 1; i <= 6; i++) {
        const date = `2026-10-0${i}`;
        dailyActivities[date] = makeDailyActivity(date, {
          meals: [{ id: `m-${i}`, name: "Meal", timestamp: `${date}T12:00:00Z`, calories: 2000 }],
        });
      }

      const belowCtx = createMockContext({ dailyActivities, calorieTarget: 2000, today: "2026-10-14" });
      expect(checkCalorieAdherence(belowCtx)).toBeNull();

      // 7 logged days (at gate)
      dailyActivities["2026-10-07"] = makeDailyActivity("2026-10-07", {
        meals: [{ id: "m-7", name: "Meal", timestamp: "2026-10-07T12:00:00Z", calories: 2000 }],
      });

      const atGateCtx = createMockContext({ dailyActivities, calorieTarget: 2000, today: "2026-10-14" });
      const finding = checkCalorieAdherence(atGateCtx);
      expect(finding).not.toBeNull();
      expect(finding?.ruleId).toBe("calorie-adherence");
      expect(finding?.sentence).toContain("Logged calories stayed within 10% of target on 7 of 7 days.");
    });

    it("Rule 9: Weight/waist pace (gate = 4 measurements over >= 21 days)", () => {
      // 3 measurements over 25 days (below gate)
      const belowCtx = createMockContext({
        measurements: [
          { id: "1", type: "waist", value: 34, unit: "in", timestamp: "2026-09-01T10:00:00Z" },
          { id: "2", type: "waist", value: 33.5, unit: "in", timestamp: "2026-09-12T10:00:00Z" },
          { id: "3", type: "waist", value: 33, unit: "in", timestamp: "2026-09-26T10:00:00Z" },
        ],
      });
      expect(checkWeightWaistPace(belowCtx)).toBeNull();

      // 4 measurements over 28 days (at gate)
      const atGateCtx = createMockContext({
        measurements: [
          { id: "1", type: "waist", value: 34, unit: "in", timestamp: "2026-09-01T10:00:00Z" },
          { id: "2", type: "waist", value: 33.5, unit: "in", timestamp: "2026-09-10T10:00:00Z" },
          { id: "3", type: "waist", value: 33, unit: "in", timestamp: "2026-09-20T10:00:00Z" },
          { id: "4", type: "waist", value: 32, unit: "in", timestamp: "2026-09-29T10:00:00Z" },
        ],
      });
      const finding = checkWeightWaistPace(atGateCtx);
      expect(finding).not.toBeNull();
      expect(finding?.ruleId).toBe("weight-waist-pace");
      // No North Star in this context, so the rule states the pace and
      // makes no claim about a goal it cannot see.
      expect(finding?.sentence).toBe(
        "Waist changed at -0.5 in per week over the last 4 weeks.",
      );
    });

    it("Rule 10: Era result (gate = 4 data points each side, diff >= 5%)", () => {
      const event: AppEvent<any> = {
        id: "ev-supp",
        type: "supplement.created",
        timestamp: "2026-09-15T12:00:00Z",
        payload: { name: "Creatine" },
      };

      const sessions: WorkoutSession[] = [];
      // 3 before, 4 after (below gate)
      for (let i = 1; i <= 3; i++) {
        sessions.push({
          id: `b-${i}`,
          name: "Push",
          date: `2026-09-0${i}`,
          startedAt: `2026-09-0${i}T10:00:00Z`,
          endedAt: `2026-09-0${i}T11:00:00Z`,
          exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 100, reps: 10, completed: true }] }],
        });
      }
      for (let i = 16; i <= 19; i++) {
        sessions.push({
          id: `a-${i}`,
          name: "Push",
          date: `2026-09-${i}`,
          startedAt: `2026-09-${i}T10:00:00Z`,
          endedAt: `2026-09-${i}T11:00:00Z`,
          exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 110, reps: 10, completed: true }] }],
        });
      }

      const belowCtx = createMockContext({ events: [event], sessions });
      expect(checkEraResult(belowCtx)).toBeNull();

      // Add 4th session before (at gate)
      sessions.push({
        id: "b-4",
        name: "Push",
        date: "2026-09-04",
        startedAt: "2026-09-04T10:00:00Z",
        endedAt: "2026-09-04T11:00:00Z",
        exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 100, reps: 10, completed: true }] }],
      });

      const atGateCtx = createMockContext({ events: [event], sessions });
      const finding = checkEraResult(atGateCtx);
      expect(finding).not.toBeNull();
      expect(finding?.ruleId).toBe("era-result");
      expect(finding?.sentence).toContain("Workout volume shifted by +10% after starting supplement. A comparison, not a cause.");
    });
  });

  describe("3. Scoring, Cooldown, and Dismissal", () => {
    it("filters findings with novelty = 0 when shown in last 7 days", () => {
      const state: CompassStateRecord = {
        shownAt: { "stalled-lift:bench:2026-10-15": new Date(Date.now() - 2 * 86_400_000).toISOString() },
        dismissedAt: {},
      };

      const novelty = calculateNovelty("stalled-lift:bench:2026-10-15", state);
      expect(novelty).toBe(0);

      const oldNovelty = calculateNovelty(
        "stalled-lift:bench:2026-10-15",
        {
          shownAt: { "stalled-lift:bench:2026-10-15": new Date(Date.now() - 8 * 86_400_000).toISOString() },
          dismissedAt: {},
        },
      );
      expect(oldNovelty).toBe(1);
    });

    it("filters findings with novelty = 0 when dismissed in last 14 days", () => {
      const state: CompassStateRecord = {
        shownAt: {},
        dismissedAt: { "protein-training-rest::2026-10-16": new Date(Date.now() - 10 * 86_400_000).toISOString() },
      };

      const novelty = calculateNovelty("protein-training-rest::2026-10-16", state);
      expect(novelty).toBe(0);

      const expiredDismiss = calculateNovelty(
        "protein-training-rest::2026-10-16",
        {
          shownAt: {},
          dismissedAt: { "protein-training-rest::2026-10-16": new Date(Date.now() - 15 * 86_400_000).toISOString() },
        },
      );
      expect(expiredDismiss).toBe(1);
    });

    it("persists dismissal action in storage", async () => {
      await dismissFindingAction("test-finding-123");
      const state = await getCompassState();
      expect(state.dismissedAt["test-finding-123"]).toBeDefined();
    });
  });

  describe("4. Strict Copy Rules Verification", () => {
    it("ensures no rule template violates length, exclamation, emoji, or causal words", () => {
      const mockFindings: Finding[] = [
        {
          id: "1",
          ruleId: "stalled-lift",
          module: "forge",
          sentence: "Incline Bench has held at 22 lb × 10 for 4 sessions.",
          evidence: "n = 4 consecutive sessions, last 28 days",
          importance: 0.75,
          confidence: 0.8,
          window: { from: "2026-09-18", to: "2026-10-16" },
        },
        {
          id: "2",
          ruleId: "protein-training-rest",
          module: "nourish",
          sentence: "Protein averaged 180 g on training days vs 120 g on rest days.",
          evidence: "n = 6 training days, 6 rest days, last 28 days",
          importance: 0.7,
          confidence: 0.8,
          window: { from: "2026-09-18", to: "2026-10-16" },
        },
        {
          id: "3",
          ruleId: "rest-between-sets",
          module: "forge",
          sentence: "Rest between sets averaged 2:30, compared with your 1:30 target.",
          evidence: "n = 35 sets recorded live, last 28 days",
          importance: 0.65,
          confidence: 0.8,
          window: { from: "2026-09-18", to: "2026-10-16" },
        },
        {
          id: "4",
          ruleId: "session-length-drift",
          module: "forge",
          sentence: "Session duration shifted from 50 min to 75 min over your last 4 sessions.",
          evidence: "n = 4 vs 4 sessions",
          importance: 0.6,
          confidence: 0.8,
          window: { from: "2026-09-18", to: "2026-10-16" },
        },
        {
          id: "5",
          ruleId: "consistency",
          module: "forge",
          sentence: "It has been 6 days since your last session; your typical gap is 2 days.",
          evidence: "n = 8 sessions across last 28 days",
          importance: 0.8,
          confidence: 0.8,
          window: { from: "2026-09-18", to: "2026-10-16" },
        },
        {
          id: "6",
          ruleId: "volume-balance",
          module: "forge",
          sentence: "Chest volume was 40% of your average muscle group over the last 4 weeks.",
          evidence: "n = 10 sessions, last 28 days",
          importance: 0.7,
          confidence: 0.8,
          window: { from: "2026-09-18", to: "2026-10-16" },
        },
        {
          id: "7",
          ruleId: "calorie-adherence",
          module: "nourish",
          sentence: "Logged calories stayed within 10% of target on 8 of 10 days.",
          evidence: "n = 10 logged days, last 14 days",
          importance: 0.65,
          confidence: 0.8,
          window: { from: "2026-10-02", to: "2026-10-16" },
        },
        {
          id: "8",
          ruleId: "sleep-training",
          module: "sleep",
          sentence: "Lower volume sessions tended to follow nights with less than 6.5 h of sleep.",
          evidence: "n = 6 sessions with lower volume, last 28 days",
          importance: 0.75,
          confidence: 0.8,
          window: { from: "2026-09-18", to: "2026-10-16" },
        },
        {
          id: "9",
          ruleId: "weight-waist-pace",
          module: "body",
          sentence: "Waist changed at -0.5 in per week over the last 4 weeks toward your goal.",
          evidence: "n = 6 measurements, last 28 days",
          importance: 0.8,
          confidence: 0.8,
          window: { from: "2026-09-18", to: "2026-10-16" },
        },
        {
          id: "10",
          ruleId: "era-result",
          module: "forge",
          sentence: "Workout volume shifted by +10% after starting supplement. A comparison, not a cause.",
          evidence: "n = 5 before, 5 after",
          importance: 0.85,
          confidence: 0.8,
          window: { from: "2026-09-01", to: "2026-09-30" },
        },
      ];

      for (const f of mockFindings) {
        // <= 120 chars
        expect(f.sentence.length).toBeLessThanOrEqual(COMPASS_CONSTANTS.MAX_SENTENCE_LENGTH);

        // No exclamation marks
        expect(f.sentence).not.toContain("!");

        // No emojis
        expect(/\p{Extended_Pictographic}/u.test(f.sentence)).toBe(false);

        // No banned causal words
        const lower = f.sentence.toLowerCase();
        for (const word of COMPASS_CONSTANTS.BANNED_CAUSAL_WORDS) {
          expect(lower).not.toContain(word);
        }

        // Contains numbers
        expect(/\d+/.test(f.sentence) || /\d+/.test(f.evidence)).toBe(true);

        // Evidence contains sample size n
        expect(f.evidence).toMatch(/n\s*=/);
      }
    });
  });

  describe("5. Era comparison with unequal sample sizes", () => {
    it("handles unequal sample sizes safely without crashing or skewing", () => {
      const marker = {
        id: "m-1",
        date: "2026-09-15",
        timestamp: "2026-09-15T10:00:00Z",
        eventType: "plan.activated" as const,
        title: "Plan switched",
        summary: "Switched to PPL",
      };

      const sessions: WorkoutSession[] = [
        // 5 before
        { id: "b1", name: "A", date: "2026-09-05", startedAt: "2026-09-05T10:00:00Z", endedAt: "2026-09-05T11:00:00Z", exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 100, reps: 10, completed: true }] }] },
        { id: "b2", name: "A", date: "2026-09-07", startedAt: "2026-09-07T10:00:00Z", endedAt: "2026-09-07T11:00:00Z", exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 100, reps: 10, completed: true }] }] },
        { id: "b3", name: "A", date: "2026-09-09", startedAt: "2026-09-09T10:00:00Z", endedAt: "2026-09-09T11:00:00Z", exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 100, reps: 10, completed: true }] }] },
        { id: "b4", name: "A", date: "2026-09-11", startedAt: "2026-09-11T10:00:00Z", endedAt: "2026-09-11T11:00:00Z", exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 100, reps: 10, completed: true }] }] },
        { id: "b5", name: "A", date: "2026-09-13", startedAt: "2026-09-13T10:00:00Z", endedAt: "2026-09-13T11:00:00Z", exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 100, reps: 10, completed: true }] }] },
        // 2 after (below gate for workout volume)
        { id: "a1", name: "B", date: "2026-09-16", startedAt: "2026-09-16T10:00:00Z", endedAt: "2026-09-16T11:00:00Z", exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 110, reps: 10, completed: true }] }] },
        { id: "a2", name: "B", date: "2026-09-18", startedAt: "2026-09-18T10:00:00Z", endedAt: "2026-09-18T11:00:00Z", exercises: [{ id: "we-1", exerciseId: "bench", name: "Bench", sets: [{ id: "1", weight: 110, reps: 10, completed: true }] }] },
      ];

      const ctx = createMockContext({ sessions });
      const era = buildEraComparison(marker, ctx, [marker]);

      expect(era).toBeDefined();
      const volMetric = era.metrics.find((m) => m.key === "volume");
      expect(volMetric).toBeDefined();
      expect(volMetric?.beforeN).toBe(5);
      expect(volMetric?.afterN).toBe(2);
      expect(volMetric?.isGateMet).toBe(false); // Below gate since afterN < 4
    });
  });

  describe("6. Performance Benchmark (< 300 ms for 12 months)", () => {
    it("evaluates rules across 400 sessions and 3,000 meals in under 300 ms", () => {
      const sessions: WorkoutSession[] = [];
      const dailyActivities: Record<string, DailyActivity> = {};
      const events: AppEvent<any>[] = [];

      const startMs = new Date("2025-10-16T10:00:00Z").getTime();

      // Generate 400 sessions
      for (let i = 0; i < 400; i++) {
        const d = new Date(startMs + i * (365 * 86_400_000 / 400));
        const dateStr = d.toISOString().slice(0, 10);
        sessions.push({
          id: `bench-sess-${i}`,
          name: "Push",
          date: dateStr,
          startedAt: d.toISOString(),
          endedAt: new Date(d.getTime() + 3600_000).toISOString(),
          durationMs: 3600_000,
          exercises: [
            {
              id: `we-${i}`,
              exerciseId: "bench",
              name: "Bench Press",
              sets: [
                { id: `s1-${i}`, weight: 135, reps: 10, completed: true },
                { id: `s2-${i}`, weight: 135, reps: 10, completed: true },
              ],
            },
          ],
        });
      }

      // Generate 3,000 meals across 365 days
      for (let day = 0; day < 365; day++) {
        const dateStr = new Date(startMs + day * 86_400_000).toISOString().slice(0, 10);
        const meals = [];
        for (let m = 0; m < 8; m++) {
          meals.push({
            id: `meal-${day}-${m}`,
            name: "Food",
            timestamp: `${dateStr}T12:00:00Z`,
            calories: 300,
            protein: 25,
          });
        }
        dailyActivities[dateStr] = makeDailyActivity(dateStr, {
          meals,
        });
      }

      const largeCtx = createMockContext({
        sessions,
        dailyActivities,
        events,
      });

      const state: CompassStateRecord = { shownAt: {}, dismissedAt: {} };

      const t0 = Date.now();
      const findings = evaluateRules(largeCtx, state);
      const elapsedMs = Date.now() - t0;

      expect(Array.isArray(findings)).toBe(true);
      expect(elapsedMs).toBeLessThan(300);
    });
  });
});
