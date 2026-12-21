import { detectPrs } from "@/services/forge/history";
import { getProgressionSuggestion } from "@/services/forge/progression";
import { estimateCardio } from "@/services/nourish/cardio";
import type { WorkoutExercise, WorkoutSession } from "@/types/gymos";

const NOW = new Date("2026-10-20T12:00:00Z");

describe("Round Two R05, R07, R08: Cardio typed parsing, mixed loads & false bodyweight PRs", () => {
  describe("R05: Cardio parsing acceptance cases", () => {
    it("C04: accepts singular 'minute'", () => {
      expect(estimateCardio("run 30 minute", 70)?.minutes).toBe(30);
    });

    it("C05: accepts seconds ('run 90 sec' -> 1.5 min)", () => {
      expect(estimateCardio("run 90 sec", 70)?.minutes).toBeCloseTo(1.5, 2);
    });

    it("C11: computes duration from pace ('run 5 km at 6 min/km' -> 30 min, NOT 6 min)", () => {
      const est = estimateCardio("run 5 km at 6 min/km", 70);
      expect(est).not.toBeNull();
      expect(est?.distanceKm).toBe(5);
      expect(est?.minutes).toBe(30);
    });

    it("C14: parses grouped steps ('10,000 steps')", () => {
      const est = estimateCardio("10,000 steps", 70);
      expect(est?.steps).toBe(10000);
    });

    it("C17: preserves negative downhill incline sign", () => {
      const est = estimateCardio("treadmill 30 min at -5% incline", 70);
      expect(est?.detail).toContain("-5% incline");
    });

    it("C21: rejects negated cardio directly in estimateCardio", () => {
      expect(estimateCardio("I did not run 30 min", 70)).toBeNull();
    });

    it("C24: preserves user-reported calories ('walk 30 min burned 200 kcal')", () => {
      const est = estimateCardio("walk 30 min burned 200 kcal", 70);
      expect(est?.minutes).toBe(30);
      expect(est?.kcal).toBe(200);
      expect(est?.isEstimate).toBe(false);
    });

    it("C28: rejects implausible speed ('run 5 km in 2 min')", () => {
      expect(estimateCardio("run 5 km in 2 min", 70)).toBeNull();
    });

    it("C33: parses meters regardless of word order ('swim 1000m')", () => {
      expect(estimateCardio("swim 1000m", 70)?.distanceKm).toBe(1);
      expect(estimateCardio("1000m swim", 70)?.distanceKm).toBe(1);
    });
  });

  describe("R07: Mixed-load progression suppression", () => {
    it("suppresses a single-load suggestion when working sets mix 50 kg and 30 kg", () => {
      const ex: WorkoutExercise = {
        id: "e1",
        exerciseId: "barbell-bench",
        name: "Bench Press",
        loadType: "barbell",
        repTarget: "8-10",
        sets: [
          { id: "1", reps: 10, weight: 50, unit: "kg", completed: true },
          { id: "2", reps: 10, weight: 30, unit: "kg", completed: true },
        ],
      };
      const s1: WorkoutSession = {
        id: "s1",
        name: "Push",
        date: "2026-10-10",
        startedAt: "2026-10-10T09:00:00Z",
        endedAt: "2026-10-10T10:00:00Z",
        exercises: [ex],
      };
      const s2: WorkoutSession = {
        id: "s2",
        name: "Push",
        date: "2026-10-15",
        startedAt: "2026-10-15T09:00:00Z",
        endedAt: "2026-10-15T10:00:00Z",
        exercises: [ex],
      };

      expect(
        getProgressionSuggestion({
          exercise: ex,
          sessions: [s1, s2],
          unit: "kg",
          now: NOW,
        }),
      ).toBeNull();
    });
  });

  describe("R08: Equivalent bodyweight comparison", () => {
    it("same 10 bodyweight reps never becomes a false strength PR just because 70 kg BW was recorded", () => {
      const withoutBw: WorkoutSession = {
        id: "s1",
        name: "Pull",
        date: "2026-10-10",
        startedAt: "2026-10-10T09:00:00Z",
        endedAt: "2026-10-10T10:00:00Z",
        exercises: [
          {
            id: "e1",
            exerciseId: "pullup",
            name: "Pull-up",
            bodyweight: true,
            loadType: "bodyweight",
            sets: [{ id: "st1", reps: 10, weight: 0, completed: true }],
          },
        ],
      };
      const withBw: WorkoutSession = {
        id: "s2",
        name: "Pull",
        date: "2026-10-15",
        startedAt: "2026-10-15T09:00:00Z",
        endedAt: "2026-10-15T10:00:00Z",
        bodyweightKg: 70,
        exercises: [
          {
            id: "e2",
            exerciseId: "pullup",
            name: "Pull-up",
            bodyweight: true,
            loadType: "bodyweight",
            sets: [{ id: "st2", reps: 10, weight: 0, completed: true }],
          },
        ],
      };

      expect(detectPrs([withoutBw, withBw], withBw)).toHaveLength(0);
    });
  });
});
