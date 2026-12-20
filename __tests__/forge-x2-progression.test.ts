import { getProgressionSuggestion } from "@/services/forge/progression";
import type { WorkoutExercise, WorkoutSession } from "@/types/gymos";

function makeSession(date: string, exerciseId: string, reps: number, weightKg: number): WorkoutSession {
  return {
    id: `sess-${date}`,
    name: "Push",
    date,
    startedAt: `${date}T10:00:00Z`,
    endedAt: `${date}T11:00:00Z`,
    exercises: [
      {
        id: `we-${date}`,
        exerciseId,
        name: "Incline Dumbbell Press",
        loadType: "dumbbell",
        repTarget: "8-10",
        sets: [
          { id: "s1", reps, weight: weightKg, unit: "kg", completed: true },
          { id: "s2", reps, weight: weightKg, unit: "kg", completed: true },
          { id: "s3", reps, weight: weightKg, unit: "kg", completed: true },
        ],
      },
    ],
  };
}

describe("Batch X2: Progression suggestion in Forge", () => {
  const NOW = new Date("2026-10-15T12:00:00Z");
  const exercise: WorkoutExercise = {
    id: "we-current",
    exerciseId: "incline-db-press",
    name: "Incline Dumbbell Press",
    loadType: "dumbbell",
    repTarget: "8-10",
    sets: [
      { id: "s1", reps: 10, weight: 10, unit: "kg", completed: false },
      { id: "s2", reps: 10, weight: 10, unit: "kg", completed: false },
    ],
  };

  it("suggests next increment when user hit top of rep range in last 2 sessions", () => {
    const s1 = makeSession("2026-10-10", "incline-db-press", 10, 10); // 10 kg, hit 10 reps (top)
    const s2 = makeSession("2026-10-13", "incline-db-press", 10, 10); // 10 kg, hit 10 reps (top)

    const suggestion = getProgressionSuggestion({
      exercise,
      sessions: [s1, s2],
      unit: "kg",
      enabled: true,
      now: NOW,
    });

    expect(suggestion).not.toBeNull();
    expect(suggestion?.suggestedWeight).toBe(12.5); // 10 kg + 2.5 kg step
    expect(suggestion?.text).toBe("Try 12.5 kg each today");
  });

  it("formats weight and text correctly for lb", () => {
    const s1 = makeSession("2026-10-10", "incline-db-press", 10, 10);
    const s2 = makeSession("2026-10-13", "incline-db-press", 10, 10);

    const suggestion = getProgressionSuggestion({
      exercise,
      sessions: [s1, s2],
      unit: "lb",
      enabled: true,
      now: NOW,
    });

    expect(suggestion).not.toBeNull();
    expect(suggestion?.unit).toBe("lb");
    expect(suggestion?.text).toMatch(/Try \d+(\.\d+)? lb( each)? today/);
  });

  it("returns null when user missed top reps in one of the sessions", () => {
    const s1 = makeSession("2026-10-10", "incline-db-press", 8, 10); // Hit only 8 reps (< 10)
    const s2 = makeSession("2026-10-13", "incline-db-press", 10, 10);

    const suggestion = getProgressionSuggestion({
      exercise,
      sessions: [s1, s2],
      unit: "kg",
      enabled: true,
    });

    expect(suggestion).toBeNull();
  });

  it("returns null when fewer than 2 sessions are completed", () => {
    const s1 = makeSession("2026-10-10", "incline-db-press", 10, 10);

    const suggestion = getProgressionSuggestion({
      exercise,
      sessions: [s1],
      unit: "kg",
      enabled: true,
    });

    expect(suggestion).toBeNull();
  });

  it("returns null when disabled via settings", () => {
    const s1 = makeSession("2026-10-10", "incline-db-press", 10, 10);
    const s2 = makeSession("2026-10-13", "incline-db-press", 10, 10);

    const suggestion = getProgressionSuggestion({
      exercise,
      sessions: [s1, s2],
      unit: "kg",
      enabled: false,
    });

    expect(suggestion).toBeNull();
  });

  it("never suggests for bodyweight or assisted exercises", () => {
    const s1 = makeSession("2026-10-10", "pullup", 10, 0);
    const s2 = makeSession("2026-10-13", "pullup", 10, 0);

    const bwExercise: WorkoutExercise = {
      ...exercise,
      exerciseId: "pullup",
      bodyweight: true,
      loadType: "bodyweight",
    };

    const suggestion = getProgressionSuggestion({
      exercise: bwExercise,
      sessions: [s1, s2],
      unit: "kg",
      enabled: true,
    });

    expect(suggestion).toBeNull();
  });
});
