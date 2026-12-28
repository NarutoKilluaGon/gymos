import {
  buildDataTrustLine,
  checkSetSanity,
  detectOutlierWeeks,
  isFlaggedSet,
  isValidSession,
  safeComparisonLine,
  validSessions,
} from "@/services/forge/hygiene";
import type { WorkoutSession, WorkoutSet } from "@/types/gymos";
import { addDaysToKey } from "@/utils/date";

function makeSet(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: "st", reps: 8, weight: 60, unit: "kg", completed: true, ...overrides };
}

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: "s1",
    name: "Push",
    date: "2026-12-20",
    startedAt: "2026-12-20T10:00:00.000Z",
    endedAt: "2026-12-20T10:45:00.000Z",
    durationMs: 45 * 60_000,
    exercises: [
      { id: "e1", exerciseId: "bench", name: "Bench", sets: [makeSet(), makeSet(), makeSet()] },
    ],
    ...overrides,
  };
}

describe("isValidSession", () => {
  it("accepts finished session with >=3 working sets and >=5 min duration", () => {
    expect(isValidSession(makeSession())).toBe(true);
  });

  it("rejects unfinished, ignored, short (<5 min), or <3 working sets", () => {
    expect(isValidSession(makeSession({ endedAt: undefined }))).toBe(false);
    expect(isValidSession(makeSession({ ignoreInAnalytics: true }))).toBe(false);
    expect(isValidSession(makeSession({ durationMs: 60_000 }))).toBe(false);
    expect(
      isValidSession(
        makeSession({
          exercises: [{ id: "e1", exerciseId: "bench", name: "Bench", sets: [makeSet(), makeSet()] }],
        }),
      ),
    ).toBe(false);
  });

  it("accepts short/empty session when user explicitly marks keepInAnalytics", () => {
    expect(isValidSession(makeSession({ durationMs: 60_000, keepInAnalytics: true }))).toBe(true);
    expect(isValidSession(makeSession({ ignoreInAnalytics: true, keepInAnalytics: true }))).toBe(false);
  });

  it("validSessions filters out invalid sessions", () => {
    const good = makeSession({ id: "good" });
    const bad = makeSession({ id: "bad", durationMs: 30_000 });
    expect(validSessions([good, bad]).map((s) => s.id)).toEqual(["good"]);
  });
});

describe("checkSetSanity", () => {
  it("flags reps > 100 or weight above unit-aware ceiling without blocking", () => {
    expect(checkSetSanity({ reps: 100, weight: 100, unit: "kg" }).flagged).toBe(false);
    expect(checkSetSanity({ reps: 101, weight: 20, unit: "kg" })).toEqual({
      flagged: true,
      warning: "Is that right?",
    });
    expect(checkSetSanity({ reps: 5, weight: 501, unit: "kg" }).flagged).toBe(true);
    expect(checkSetSanity({ reps: 5, weight: 1101, unit: "lb" }).flagged).toBe(true);
    expect(checkSetSanity({ reps: 5, weight: 900, unit: "lb" }).flagged).toBe(false);
  });

  it("clears flag once user confirms", () => {
    expect(isFlaggedSet(makeSet({ reps: 797, weight: 4646, unit: "kg" }))).toBe(true);
    expect(
      isFlaggedSet(makeSet({ reps: 797, weight: 4646, unit: "kg", confirmedUnusual: true })),
    ).toBe(false);
  });
});

describe("detectOutlierWeeks", () => {
  it("flags a week exceeding 5x median of prior 8 valid weeks (needs >=4 prior weeks)", () => {
    const start = "2026-10-05"; // Monday
    const sessions: WorkoutSession[] = [];
    // 5 normal weeks: 3 sets * 8 * 60 = 1440 kg each
    for (let w = 0; w < 5; w++) {
      const date = addDaysToKey(start, w * 7);
      sessions.push(makeSession({ id: `w${w}`, date }));
    }
    // 6th week: 3 sets * 8 * 400 = 9600 kg (> 5 * 1440 = 7200)
    sessions.push(
      makeSession({
        id: "spike",
        date: addDaysToKey(start, 5 * 7),
        exercises: [
          {
            id: "e1",
            exerciseId: "sq",
            name: "Squat",
            sets: [
              makeSet({ weight: 400 }),
              makeSet({ weight: 400 }),
              makeSet({ weight: 400 }),
            ],
          },
        ],
      }),
    );

    const { weekVolumes, outlierWeekStarts } = detectOutlierWeeks(sessions);
    expect(weekVolumes).toHaveLength(6);
    expect(outlierWeekStarts.has(addDaysToKey(start, 5 * 7))).toBe(true);
  });
});

describe("no comparison against nothing & data trust line", () => {
  it("omits comparison when either window is empty", () => {
    expect(safeComparisonLine(0, 5, () => "+5")).toBeNull();
    expect(safeComparisonLine(5, 0, () => "+5")).toBeNull();
    expect(safeComparisonLine(5, 4, () => "+1")).toBe("+1");
  });

  it("formats trust line cleanly", () => {
    expect(buildDataTrustLine(48, 56)).toBe("Based on 48 of 56 days logged");
  });
});
