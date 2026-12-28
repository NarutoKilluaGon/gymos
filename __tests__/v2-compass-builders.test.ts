import {
  buildPatterns,
  buildTrajectoryProjection,
  buildYourStory,
  buildYourWeek,
  buildYouVsYou,
  detectReturnRecognition,
  selectColdStartState,
} from "@/services/compass/v2-builders";
import type { CompassDataContext } from "@/services/compass/types";
import type { WorkoutSession } from "@/types/gymos";
import { addDaysToKey } from "@/utils/date";

function makeValidSession(id: string, date: string, weight = 60): WorkoutSession {
  return {
    id,
    name: "Push",
    date,
    startedAt: `${date}T10:00:00.000Z`,
    endedAt: `${date}T10:45:00.000Z`,
    durationMs: 45 * 60_000,
    exercises: [
      {
        id: "e1",
        exerciseId: "bench",
        name: "Bench",
        sets: [
          { id: "s1", reps: 8, weight, unit: "kg", completed: true },
          { id: "s2", reps: 8, weight, unit: "kg", completed: true },
          { id: "s3", reps: 8, weight, unit: "kg", completed: true },
        ],
      },
    ],
  };
}

function makeCtx(overrides: Partial<CompassDataContext> = {}): CompassDataContext {
  return {
    today: "2026-12-28",
    sessions: [],
    dailyActivities: {},
    events: [],
    measurements: [],
    photos: [],
    supplements: [],
    steps: {},
    calorieTarget: 2200,
    proteinTarget: 120,
    weightUnit: "kg",
    lengthUnit: "in",
    restTargetSeconds: 90,
    ...overrides,
  };
}

describe("Compass v2 pure builders", () => {
  it("selects cold-start state at days 3, 7, 10, 14", () => {
    expect(selectColdStartState(2).phase).toBe("building"); // day 3
    expect(selectColdStartState(6).phase).toBe("early"); // day 7
    expect(selectColdStartState(9).phase).toBe("early"); // day 10
    expect(selectColdStartState(13).phase).toBe("full"); // day 14
  });

  it("requires >= 4 points over >= 21 days for trajectory projection", () => {
    expect(
      buildTrajectoryProjection(
        [{ date: "2026-12-20", value: 32 }],
        30,
        "waist",
      ).canProject,
    ).toBe(false);

    const short = buildTrajectoryProjection(
      [
        { date: "2026-12-10", value: 32 },
        { date: "2026-12-12", value: 31.8 },
        { date: "2026-12-14", value: 31.6 },
        { date: "2026-12-16", value: 31.4 },
      ],
      30,
      "waist",
    );
    expect(short.canProject).toBe(false);
    expect(short.reason).toContain("days");

    const ok = buildTrajectoryProjection(
      [
        { date: "2026-11-28", value: 32 },
        { date: "2026-12-08", value: 31.5 },
        { date: "2026-12-18", value: 31.0 },
        { date: "2026-12-28", value: 30.5 },
      ],
      29.5,
      "waist",
    );
    expect(ok.canProject).toBe(true);
    expect(ok.fastEtaDays).toBeGreaterThan(0);
  });

  it("detects return recognition at 6 vs 7 days", () => {
    const gap6 = [
      makeValidSession("s1", "2026-12-20"),
      makeValidSession("s2", "2026-12-26"),
    ];
    expect(detectReturnRecognition(gap6)).toBeNull();

    const gap7 = [
      makeValidSession("s1", "2026-12-20"),
      makeValidSession("s2", "2026-12-27"),
    ];
    const ret = detectReturnRecognition(gap7);
    expect(ret?.title).toBe("Back after 7 days.");
  });

  it("builds positive-only story entries and never emits missed/deleted events", () => {
    const story = buildYourStory({
      events: [
        { id: "e1", type: "workout.deleted", timestamp: "2026-12-25T10:00:00Z", payload: { workoutId: "w1" } },
        { id: "e2", type: "experiment.started", timestamp: "2026-12-26T10:00:00Z", payload: { experimentId: "x1", targetKey: "protein", from: 120, to: 100, plannedDays: 14, watch: ["sessionVolume"] } },
      ],
      pinnedNotes: [{ id: "n1", text: "Felt steady today.", timestamp: "2026-12-27T10:00:00Z", pinned: true }],
      sessions: [makeValidSession("s1", "2026-12-10"), makeValidSession("s2", "2026-12-20")],
      photos: [{ id: "p1", uri: "file://a.jpg", date: "2026-12-12", timestamp: "2026-12-12T10:00:00Z", kind: "front" }],
      weightUnit: "kg",
    });
    expect(story.length).toBeGreaterThanOrEqual(3);
    expect(story.some((e) => e.chip === "Return")).toBe(true);
    expect(story.some((e) => e.chip === "Note" && e.quote)).toBe(true);
    expect(story.some((e) => e.title.toLowerCase().includes("delete"))).toBe(false);
  });

  it("enforces You vs you gates and includes data trust line", () => {
    const ctx = makeCtx();
    const res = buildYouVsYou({ ctx, weeksAgo: 4 });
    expect(res.rows).toEqual([]);
    expect(res.trustLine).toBe("Based on 0 of 56 days logged");
  });

  it("builds patterns only when >= 5 days on each side", () => {
    const dailyActivities: CompassDataContext["dailyActivities"] = {};
    const sessions: WorkoutSession[] = [];
    for (let i = 0; i < 6; i++) {
      const dLow = addDaysToKey("2026-12-28", -(i * 2 + 1));
      const dHigh = addDaysToKey("2026-12-28", -(i * 2));
      sessions.push(makeValidSession(`l${i}`, dLow, 50));
      sessions.push(makeValidSession(`h${i}`, dHigh, 70));
      dailyActivities[dLow] = {
        date: dLow,
        water: [],
        workouts: [],
        meals: [],
        sleep: [{ id: `sl-${i}`, startedAt: `${dLow}T01:00:00Z`, endedAt: `${dLow}T06:30:00Z` }],
        measurements: [],
        journal: [],
      };
      dailyActivities[dHigh] = {
        date: dHigh,
        water: [],
        workouts: [],
        meals: [],
        sleep: [{ id: `sh-${i}`, startedAt: `${dHigh}T00:00:00Z`, endedAt: `${dHigh}T08:00:00Z` }],
        measurements: [],
        journal: [],
      };
    }
    const patterns = buildPatterns({
      ctx: makeCtx({ sessions, dailyActivities }),
      targets: [],
    });
    expect(patterns.length).toBeGreaterThan(0);
    expect(patterns[0]!.sentence).toContain("Session volume ran");
    expect(patterns[0]!.evidence).toContain("n = 6 with, n = 6 without");
  });

  it("builds Your week card with deterministic title", () => {
    const week = buildYourWeek({
      ctx: makeCtx({
        sessions: [makeValidSession("s1", "2026-12-28")],
      }),
      targets: [{ key: "trainingDays", label: "Training days", moduleDot: "ember", value: 3, unit: "days/wk", source: "you" }],
    });
    expect(["A full week", "A steady one", "A lighter week"]).toContain(week.title);
    expect(week.tiles.length).toBeGreaterThanOrEqual(1);
  });
});
