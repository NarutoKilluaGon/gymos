import { computeStreak, isPlannedRestDay, STREAK_RULE_EXPLANATION } from "@/services/streak";
import type { Plan } from "@/types/forge";
import type { DailyActivity } from "@/types/gymos";

function makeActivity(date: string, active: boolean): DailyActivity {
  return {
    date,
    water: active ? [{ id: "w1", amountMl: 500, timestamp: `${date}T10:00:00Z` }] : [],
    workouts: [],
    meals: [],
    sleep: [],
    measurements: [],
    journal: [],
  };
}

describe("Batch X4: Streak rules (plan rest days and grace days)", () => {
  const plan: Plan = {
    id: "p1",
    name: "3-day split",
    days: [
      { id: "d1", name: "Day 1", exercises: [{ exerciseId: "bench", name: "Bench", sets: 3, reps: "8-10", weight: 60 }] },
      { id: "d2", name: "Day 2", exercises: [{ exerciseId: "squat", name: "Squat", sets: 3, reps: "8-10", weight: 80 }] },
      { id: "d3", name: "Day 3", exercises: [{ exerciseId: "deadlift", name: "Deadlift", sets: 3, reps: "8-10", weight: 100 }] },
    ],
    // Schedule: 1=Mon(d1), 3=Wed(d2), 5=Fri(d3). Tue(2), Thu(4), Sat(6), Sun(0) are rest days
    schedule: {
      "1": "d1",
      "3": "d2",
      "5": "d3",
    },
    rotate: false,
    deload: false,
    updatedAt: "2026-10-01T00:00:00Z",
  };

  it("identifies planned rest days based on plan schedule", () => {
    // 2026-10-12 is Monday (weekday 1) -> workout day
    expect(isPlannedRestDay("2026-10-12", plan)).toBe(false);
    // 2026-10-13 is Tuesday (weekday 2) -> rest day
    expect(isPlannedRestDay("2026-10-13", plan)).toBe(true);
    // 2026-10-14 is Wednesday (weekday 3) -> workout day
    expect(isPlannedRestDay("2026-10-14", plan)).toBe(false);
    // 2026-10-15 is Thursday (weekday 4) -> rest day
    expect(isPlannedRestDay("2026-10-15", plan)).toBe(true);
  });

  it("does not break streak on planned rest days", () => {
    // Mon 10-12 active, Tue 10-13 planned rest, Wed 10-14 active
    const now = new Date("2026-10-14T15:00:00Z");
    const all: Record<string, DailyActivity> = {
      "2026-10-14": makeActivity("2026-10-14", true),
      "2026-10-13": makeActivity("2026-10-13", false), // Rest day
      "2026-10-12": makeActivity("2026-10-12", true),
    };

    const streak = computeStreak(all, new Set(), {}, now, plan);
    // Both active days counted and rest day did not break streak
    expect(streak.days).toBe(2);
    expect(streak.todayActive).toBe(true);
  });

  it("allows 1 grace day per week for an unplanned missed workout", () => {
    // Mon 10-12 active, Wed 10-14 active, but Mon was workout day.
    // Say Thu 10-15 was rest, but Fri 10-16 was workout day and was MISSED (unplanned).
    // Sat 10-17 rest, Sun 10-18 active.
    const now = new Date("2026-10-18T15:00:00Z");
    const all: Record<string, DailyActivity> = {
      "2026-10-18": makeActivity("2026-10-18", true),
      "2026-10-17": makeActivity("2026-10-17", false), // Sat = rest
      "2026-10-16": makeActivity("2026-10-16", false), // Fri = workout day MISSED (grace day used!)
      "2026-10-15": makeActivity("2026-10-15", false), // Thu = rest
      "2026-10-14": makeActivity("2026-10-14", true),  // Wed = workout active
    };

    const streak = computeStreak(all, new Set(), {}, now, plan);
    expect(streak.days).toBe(2); // 10-18 and 10-14 are active; 10-16 was excused by grace
    expect(streak.todayActive).toBe(true);
  });

  it("breaks streak when more than 1 unplanned day is missed in the same week", () => {
    // Wed 10-14 missed (grace used), Fri 10-16 also missed (exceeds 1 grace per week)
    const now = new Date("2026-10-18T15:00:00Z");
    const all: Record<string, DailyActivity> = {
      "2026-10-18": makeActivity("2026-10-18", true),
      "2026-10-17": makeActivity("2026-10-17", false), // Sat = rest
      "2026-10-16": makeActivity("2026-10-16", false), // Fri = workout missed (1st grace)
      "2026-10-15": makeActivity("2026-10-15", false), // Thu = rest
      "2026-10-14": makeActivity("2026-10-14", false), // Wed = workout missed (2nd missed -> breaks)
      "2026-10-12": makeActivity("2026-10-12", true),  // Mon = active
    };

    const streak = computeStreak(all, new Set(), {}, now, plan);
    expect(streak.days).toBe(1); // Only 10-18 counted because 10-14 broke the streak
  });

  it("provides exact user explanation sentence", () => {
    expect(STREAK_RULE_EXPLANATION).toBe(
      "Rest days in your plan don't break your streak, plus you have 1 grace day per week.",
    );
  });
});
