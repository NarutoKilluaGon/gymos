import { checkConsistency } from "@/services/compass/rules/consistency";
import type { CompassDataContext } from "@/services/compass/types";
import type { WorkoutSession } from "@/types/gymos";
import { addDaysToKey } from "@/utils/date";

function makeSession(id: string, date: string): WorkoutSession {
  return {
    id,
    name: id,
    date,
    startedAt: `${date}T10:00:00.000Z`,
    endedAt: `${date}T11:00:00.000Z`,
    durationMs: 3_600_000,
    exercises: [],
  };
}

function baseCtx(sessions: WorkoutSession[]): CompassDataContext {
  return {
    today: "2026-12-28",
    sessions,
    dailyActivities: {},
    events: [],
    measurements: [],
    photos: [],
    supplements: [],
    steps: {},
    activePlan: {
      id: "p1",
      name: "PPL",
      days: [
        { id: "d1", name: "Push", exercises: [{ exerciseId: "bench", name: "Bench", sets: 3, reps: "8", weight: 60 }] },
        { id: "d2", name: "Pull", exercises: [{ exerciseId: "row", name: "Row", sets: 3, reps: "8", weight: 60 }] },
      ],
      schedule: {},
      rotate: true,
      deload: false,
      updatedAt: "2026-11-01T00:00:00.000Z",
    },
    calorieTarget: 2200,
    proteinTarget: 150,
    weightUnit: "kg",
    lengthUnit: "in",
    restTargetSeconds: 90,
  };
}

describe("checkConsistency (v2 no-streak count)", () => {
  it("stays silent with fewer than 4 weeks of history", () => {
    const today = "2026-12-28";
    const sessions = [
      makeSession("s1", addDaysToKey(today, -20)),
      makeSession("s2", addDaysToKey(today, -10)),
      makeSession("s3", addDaysToKey(today, -2)),
    ];
    expect(checkConsistency(baseCtx(sessions))).toBeNull();
  });

  it("reports plain session count against median of prior 8 weeks without streak wording", () => {
    const today = "2026-12-28";
    const thisWeekStart = addDaysToKey(today, -6);
    const sessions: WorkoutSession[] = [
      // This week: 3 sessions
      makeSession("tw1", today),
      makeSession("tw2", addDaysToKey(today, -2)),
      makeSession("tw3", addDaysToKey(today, -4)),
    ];
    // Prior 6 weeks: 3 sessions each week
    for (let w = 1; w <= 6; w++) {
      const end = addDaysToKey(thisWeekStart, -1 - (w - 1) * 7);
      sessions.push(
        makeSession(`w${w}-1`, end),
        makeSession(`w${w}-2`, addDaysToKey(end, -2)),
        makeSession(`w${w}-3`, addDaysToKey(end, -4)),
      );
    }

    const finding = checkConsistency(baseCtx(sessions));
    expect(finding).not.toBeNull();
    expect(finding?.sentence).toBe("3 sessions this week. Your usual is 3.");
    expect(finding?.sentence.toLowerCase()).not.toContain("streak");
    expect(finding?.evidence).toContain("n = 6 weeks");
  });
});
