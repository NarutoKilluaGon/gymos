import {
  bestSet,
  knownLoadKg,
  loadKg,
  sessionVolumeBreakdown,
  sessionVolumeKg,
} from "@/services/forge/load";
import { detectPrs, personalRecords } from "@/services/forge/history";
import { swapExercise } from "@/services/forge/ops";
import type { WorkoutSession } from "@/types/gymos";

const now = new Date("2026-10-20T10:00:00Z");

describe("Step 01: Forge metrics + safe swaps", () => {
  it("60-second bodyweight plank contributes ZERO to weighted-rep volume", () => {
    const session: WorkoutSession = {
      id: "s1",
      name: "Core",
      startedAt: "2026-10-20T09:00:00Z",
      endedAt: "2026-10-20T09:30:00Z",
      bodyweightKg: 70,
      exercises: [
        {
          id: "ex-plank",
          exerciseId: "plank",
          name: "Plank",
          bodyweight: true,
          loadType: "timed",
          sets: [{ id: "st1", reps: 60, completed: true }],
        },
      ],
    };

    expect(sessionVolumeKg(session)).toBe(0);
    expect(loadKg(session, session.exercises[0], session.exercises[0].sets[0])).toBe(0);
    const breakdown = sessionVolumeBreakdown(session);
    expect(breakdown.volumeKg).toBe(0);
    expect(breakdown.excludedExerciseIds).toContain("plank");
    expect(breakdown.includedExerciseIds).toHaveLength(0);
  });

  it("tracks duration progress for timed exercises without Epley 1RM", () => {
    const first: WorkoutSession = {
      id: "s1",
      name: "Core 1",
      startedAt: "2026-10-01T09:00:00Z",
      endedAt: "2026-10-01T09:30:00Z",
      exercises: [
        {
          id: "e1",
          exerciseId: "plank",
          name: "Plank",
          loadType: "timed",
          sets: [{ id: "a", reps: 45, durationSec: 45, completed: true }],
        },
      ],
    };
    const second: WorkoutSession = {
      id: "s2",
      name: "Core 2",
      startedAt: "2026-10-05T09:00:00Z",
      endedAt: "2026-10-05T09:30:00Z",
      exercises: [
        {
          id: "e2",
          exerciseId: "plank",
          name: "Plank",
          loadType: "timed",
          sets: [{ id: "b", reps: 60, durationSec: 60, completed: true }],
        },
      ],
    };

    const prs = detectPrs([first, second], second);
    expect(prs).toHaveLength(1);
    expect(prs[0].exerciseId).toBe("plank");
    expect(prs[0].reps).toBe(60);
    expect(prs[0].weight).toBe(0);
  });

  it("tracks assisted exercises with lower assistance as improvement", () => {
    const s1: WorkoutSession = {
      id: "s1",
      name: "Pull 1",
      startedAt: "2026-10-01T09:00:00Z",
      endedAt: "2026-10-01T09:30:00Z",
      exercises: [
        {
          id: "e1",
          exerciseId: "assisted-pullup",
          name: "Assisted Pull-Up",
          loadType: "assisted",
          sets: [{ id: "a", reps: 8, weight: -20, assistance: 20, unit: "kg", completed: true }],
        },
      ],
    };
    const s2: WorkoutSession = {
      id: "s2",
      name: "Pull 2",
      startedAt: "2026-10-05T09:00:00Z",
      endedAt: "2026-10-05T09:30:00Z",
      exercises: [
        {
          id: "e2",
          exerciseId: "assisted-pullup",
          name: "Assisted Pull-Up",
          loadType: "assisted",
          sets: [{ id: "b", reps: 8, weight: -15, assistance: 15, unit: "kg", completed: true }],
        },
      ],
    };

    const best = bestSet(s2, s2.exercises[0]);
    expect(best?.assistance).toBe(15);
    const prs = detectPrs([s1, s2], s2);
    expect(prs).toHaveLength(1);
    expect(prs[0].exerciseId).toBe("assisted-pullup");
    // Assisted sets do NOT contribute to weighted-rep volume
    expect(sessionVolumeKg(s2)).toBe(0);
  });

  it("keeps missing bodyweight unknown and never announces a false load PR", () => {
    const s1: WorkoutSession = {
      id: "s1",
      name: "BW 1",
      startedAt: "2026-10-01T09:00:00Z",
      endedAt: "2026-10-01T09:30:00Z",
      exercises: [
        {
          id: "e1",
          exerciseId: "pushup",
          name: "Push-up",
          bodyweight: true,
          loadType: "bodyweight",
          sets: [{ id: "a", reps: 15, weight: 0, completed: true }],
        },
      ],
    };
    const s2: WorkoutSession = {
      id: "s2",
      name: "BW 2",
      startedAt: "2026-10-05T09:00:00Z",
      endedAt: "2026-10-05T09:30:00Z",
      exercises: [
        {
          id: "e2",
          exerciseId: "pushup",
          name: "Push-up",
          bodyweight: true,
          loadType: "bodyweight",
          sets: [{ id: "b", reps: 20, weight: 0, completed: true }],
        },
      ],
    };

    expect(knownLoadKg(s1, s1.exercises[0], s1.exercises[0].sets[0])).toBeNull();
    expect(sessionVolumeKg(s1)).toBe(0);
    expect(detectPrs([s1, s2], s2)).toHaveLength(0);
    expect(personalRecords([s1, s2]).pushup.weight).toBe(0);
  });

  it("preserves completed bench set when swapping remaining sets to machine press", () => {
    const session: WorkoutSession = {
      id: "s1",
      name: "Push",
      startedAt: "2026-10-20T09:00:00Z",
      exercises: [
        {
          id: "ex-bench",
          exerciseId: "bench",
          name: "Bench Press",
          loadType: "barbell",
          sets: [
            { id: "set-1", reps: 8, weight: 60, unit: "kg", completed: true },
            { id: "set-2", reps: 8, weight: 60, unit: "kg", completed: false },
            { id: "set-3", reps: 8, weight: 60, unit: "kg", completed: false },
          ],
        },
      ],
    };

    let counter = 0;
    const swapped = swapExercise(
      session,
      0,
      {
        exerciseId: "machine-press",
        name: "Machine Chest Press",
        bodyweight: false,
        loadType: "machine",
      },
      now,
      () => `new-${++counter}`,
    );

    expect(swapped.exercises).toHaveLength(2);
    // Original completed set stays under Bench Press
    expect(swapped.exercises[0].exerciseId).toBe("bench");
    expect(swapped.exercises[0].sets).toHaveLength(1);
    expect(swapped.exercises[0].sets[0].completed).toBe(true);
    expect(swapped.exercises[0].sets[0].weight).toBe(60);

    // Pending work becomes a fresh Machine Chest Press block
    expect(swapped.exercises[1].exerciseId).toBe("machine-press");
    expect(swapped.exercises[1].measurementKind).toBe("weighted_reps");
    expect(swapped.exercises[1].equipmentContext).toBe("machine");
    expect(swapped.exercises[1].loadConvention).toBe("stack");
    expect(swapped.exercises[1].substitutedFromExerciseId).toBe("bench");
    expect(swapped.exercises[1].sets).toHaveLength(2);
    expect(swapped.exercises[1].sets.every((s) => !s.completed)).toBe(true);
  });

  it("cannot inherit timed measurement type or completed status when swapping plank to bench", () => {
    const session: WorkoutSession = {
      id: "s1",
      name: "Mix",
      startedAt: "2026-10-20T09:00:00Z",
      exercises: [
        {
          id: "ex-plank",
          exerciseId: "plank",
          name: "Plank",
          bodyweight: true,
          loadType: "timed",
          sets: [{ id: "st1", reps: 60, durationSec: 60, completed: true }],
        },
      ],
    };

    const swapped = swapExercise(
      session,
      0,
      {
        exerciseId: "bench",
        name: "Bench Press",
        bodyweight: false,
        loadType: "barbell",
      },
      now,
    );

    // Plank stays intact with its completed timed set
    expect(swapped.exercises[0].exerciseId).toBe("plank");
    expect(swapped.exercises[0].loadType).toBe("timed");
    expect(swapped.exercises[0].sets[0].completed).toBe(true);

    // Bench Press starts cleanly as uncompleted barbell work
    expect(swapped.exercises[1].exerciseId).toBe("bench");
    expect(swapped.exercises[1].loadType).toBe("barbell");
    expect(swapped.exercises[1].measurementKind).toBe("weighted_reps");
    expect(swapped.exercises[1].sets[0].completed).toBe(false);
    expect(swapped.exercises[1].sets[0].durationSec).toBeUndefined();
  });
});
