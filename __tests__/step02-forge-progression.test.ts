import { buildExercise } from "@/services/forge/build";
import { getProgressionSuggestion } from "@/services/forge/progression";
import type { WorkoutExercise, WorkoutSession } from "@/types/gymos";

const NOW = new Date("2026-10-20T12:00:00Z");

function makeSession(
  id: string,
  date: string,
  exercise: WorkoutExercise,
  opts?: { deload?: boolean },
): WorkoutSession {
  return {
    id,
    name: "Test",
    date,
    startedAt: `${date}T09:00:00Z`,
    endedAt: `${date}T10:00:00Z`,
    exercises: [exercise],
    ...(opts?.deload ? { deload: true } : {}),
  };
}

describe("Step 02: Forge unified equipment-aware progression", () => {
  it("buildExercise prefills previous values WITHOUT auto-raising after one session", () => {
    const built = buildExercise({
      exercise: {
        id: "db-press",
        name: "DB Press",
        bodyweight: false,
        loadType: "dumbbell",
      },
      target: { sets: 3, reps: "8-10", weight: 20 },
      previous: [{ id: "p1", reps: 10, weight: 20, unit: "kg", completed: true }],
      deload: false,
      unit: "kg",
    });

    expect(built.progressed).toBeUndefined();
    expect(built.sets).toHaveLength(3);
    expect(built.sets.every((s) => s.weight === 20)).toBe(true);
  });

  it("deload NEVER increases set count (1 set stays 1 set)", () => {
    const built = buildExercise({
      exercise: { id: "squat", name: "Squat", bodyweight: false, loadType: "barbell" },
      target: { sets: 1, reps: "5", weight: 100 },
      previous: [{ id: "p1", reps: 5, weight: 100, unit: "kg", completed: true }],
      deload: true,
      unit: "kg",
    });

    expect(built.sets).toHaveLength(1);
    expect(built.sets[0].weight).toBe(90);
  });

  it("progresses dumbbells by 2.5 kg each (per_limb)", () => {
    const ex: WorkoutExercise = {
      id: "e1",
      exerciseId: "db-bench",
      name: "DB Bench",
      loadType: "dumbbell",
      repTarget: "8-10",
      sets: [
        { id: "1", reps: 10, weight: 10, unit: "kg", completed: true },
        { id: "2", reps: 10, weight: 10, unit: "kg", completed: true },
        { id: "3", reps: 10, weight: 10, unit: "kg", completed: true },
      ],
    };
    const s1 = makeSession("s1", "2026-10-10", ex);
    const s2 = makeSession("s2", "2026-10-15", ex);

    const suggestion = getProgressionSuggestion({
      exercise: ex,
      sessions: [s1, s2],
      unit: "kg",
      now: NOW,
    });

    expect(suggestion).not.toBeNull();
    expect(suggestion?.suggestedWeight).toBe(12.5);
    expect(suggestion?.loadConvention).toBe("per_limb");
    expect(suggestion?.text).toContain("each");
  });

  it("progresses machine stack by 5 kg (stack, no doubling)", () => {
    const ex: WorkoutExercise = {
      id: "e1",
      exerciseId: "lat-pulldown",
      name: "Lat Pulldown",
      loadType: "machine",
      repTarget: "8-10",
      sets: [
        { id: "1", reps: 10, weight: 40, unit: "kg", completed: true },
        { id: "2", reps: 10, weight: 40, unit: "kg", completed: true },
      ],
    };
    const s1 = makeSession("s1", "2026-10-10", ex);
    const s2 = makeSession("s2", "2026-10-15", ex);

    const suggestion = getProgressionSuggestion({
      exercise: ex,
      sessions: [s1, s2],
      unit: "kg",
      now: NOW,
    });

    expect(suggestion?.suggestedWeight).toBe(45);
    expect(suggestion?.loadConvention).toBe("stack");
    expect(suggestion?.text).toContain("on stack");
  });

  it("progresses barbell by 2.5 kg total (1.25 kg plates each side)", () => {
    const ex: WorkoutExercise = {
      id: "e1",
      exerciseId: "barbell-bench",
      name: "Bench Press",
      loadType: "barbell",
      repTarget: "8-10",
      sets: [
        { id: "1", reps: 10, weight: 40, unit: "kg", completed: true },
        { id: "2", reps: 10, weight: 40, unit: "kg", completed: true },
      ],
    };
    const s1 = makeSession("s1", "2026-10-10", ex);
    const s2 = makeSession("s2", "2026-10-15", ex);

    const suggestion = getProgressionSuggestion({
      exercise: ex,
      sessions: [s1, s2],
      unit: "kg",
      now: NOW,
    });

    expect(suggestion?.suggestedWeight).toBe(42.5);
    expect(suggestion?.loadConvention).toBe("total_load");
  });

  it("keeps native kg increment when display unit changes to lb", () => {
    const ex: WorkoutExercise = {
      id: "e1",
      exerciseId: "db-bench",
      name: "DB Bench",
      loadType: "dumbbell",
      repTarget: "8-10",
      sets: [{ id: "1", reps: 10, weight: 10, unit: "kg", completed: true }],
    };
    const s1 = makeSession("s1", "2026-10-10", ex);
    const s2 = makeSession("s2", "2026-10-15", ex);

    const suggestion = getProgressionSuggestion({
      exercise: ex,
      sessions: [s1, s2],
      unit: "lb",
      now: NOW,
    });

    // Native step is still +2.5 kg (10 -> 12.5 kg = ~27.6 lb), NOT +5 lb.
    expect(suggestion?.nativeUnit).toBe("kg");
    expect(suggestion?.nativeWeight).toBe(12.5);
    expect(suggestion?.suggestedWeight).toBeCloseTo(27.6, 1);
  });

  it("does NOT qualify when only 1 of 3 planned sets was completed", () => {
    const planned: WorkoutExercise = {
      id: "e-plan",
      exerciseId: "bench",
      name: "Bench",
      loadType: "barbell",
      repTarget: "8-10",
      sets: [
        { id: "1", reps: 10, weight: 60, unit: "kg", completed: false },
        { id: "2", reps: 10, weight: 60, unit: "kg", completed: false },
        { id: "3", reps: 10, weight: 60, unit: "kg", completed: false },
      ],
    };
    const incomplete: WorkoutExercise = {
      ...planned,
      sets: [{ id: "1", reps: 10, weight: 60, unit: "kg", completed: true }],
    };

    const suggestion = getProgressionSuggestion({
      exercise: planned,
      sessions: [
        makeSession("s1", "2026-10-10", incomplete),
        makeSession("s2", "2026-10-15", incomplete),
      ],
      unit: "kg",
      plannedSets: 3,
      now: NOW,
    });

    expect(suggestion).toBeNull();
  });

  it("excludes stale history, deloads, disabled suggestions, assisted and timed exercises", () => {
    const ex: WorkoutExercise = {
      id: "e1",
      exerciseId: "bench",
      name: "Bench",
      loadType: "barbell",
      repTarget: "8-10",
      sets: [{ id: "1", reps: 10, weight: 60, unit: "kg", completed: true }],
    };
    const recent = makeSession("s2", "2026-10-15", ex);
    const stale = makeSession("s0", "2026-08-01", ex);
    const deload = makeSession("s1", "2026-10-10", ex, { deload: true });

    expect(
      getProgressionSuggestion({
        exercise: ex,
        sessions: [stale, recent],
        unit: "kg",
        now: NOW,
      }),
    ).toBeNull();

    expect(
      getProgressionSuggestion({
        exercise: ex,
        sessions: [deload, recent],
        unit: "kg",
        now: NOW,
      }),
    ).toBeNull();

    expect(
      getProgressionSuggestion({
        exercise: ex,
        sessions: [makeSession("s1", "2026-10-10", ex), recent],
        unit: "kg",
        enabled: false,
        now: NOW,
      }),
    ).toBeNull();

    expect(
      getProgressionSuggestion({
        exercise: { ...ex, loadType: "timed" },
        sessions: [makeSession("s1", "2026-10-10", { ...ex, loadType: "timed" }), makeSession("s2", "2026-10-15", { ...ex, loadType: "timed" })],
        unit: "kg",
        now: NOW,
      }),
    ).toBeNull();

    expect(
      getProgressionSuggestion({
        exercise: { ...ex, loadType: "assisted" },
        sessions: [makeSession("s1", "2026-10-10", { ...ex, loadType: "assisted" }), makeSession("s2", "2026-10-15", { ...ex, loadType: "assisted" })],
        unit: "kg",
        now: NOW,
      }),
    ).toBeNull();
  });

  it("uses compatible working-set load instead of a session max spike", () => {
    const ex: WorkoutExercise = {
      id: "e1",
      exerciseId: "barbell-bench",
      name: "Bench",
      loadType: "barbell",
      repTarget: "8-10",
      sets: [
        { id: "1", reps: 10, weight: 40, unit: "kg", completed: true },
        { id: "2", reps: 10, weight: 60, unit: "kg", completed: true },
      ],
    };

    const suggestion = getProgressionSuggestion({
      exercise: ex,
      sessions: [makeSession("s1", "2026-10-10", ex), makeSession("s2", "2026-10-15", ex)],
      unit: "kg",
      now: NOW,
    });

    // Compatible working load is 40 kg (not the 60 kg single set spike)
    expect(suggestion?.suggestedWeight).toBe(42.5);
  });
});
