import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  buildRecords,
  recentDays,
  summarizeCompleteDays,
} from "@/services/nourish/insights";
import { nutrientCoverageFor } from "@/services/nourish/nutrition";
import {
  getDayStatusMap,
  markDayComplete,
  reopenDayAsPartial,
  resolveDiaryDayStatus,
} from "@/storage/repositories/nourish-day-status";
import { getFeelMap, toggleFeel } from "@/storage/repositories/nourish-feel";
import type { Meal } from "@/types/gymos";

describe("Step 06: Complete days & honest insights", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("treats breakfast-only day as partial and empty days as unlogged (not zero)", () => {
    const breakfastOnly: Meal = {
      id: "m1",
      name: "Oats",
      timestamp: "2026-10-19T08:00:00Z",
      calories: 300,
      protein: 10,
      carbs: 50,
      fat: 6,
    };
    const fullDayMeal: Meal = {
      id: "m2",
      name: "Full Day",
      timestamp: "2026-10-20T12:00:00Z",
      calories: 2200,
      protein: 150,
      carbs: 220,
      fat: 70,
    };

    const records = buildRecords([breakfastOnly, fullDayMeal], {}, {});
    const days = recentDays(
      3,
      "2026-10-20",
      records,
      { kcal: 2200, cardioReturn: 0 },
      {
        "2026-10-20": { status: "complete", updatedAt: "2026-10-20T22:00:00Z", confirmedAt: "2026-10-20T22:00:00Z" },
      },
    );

    expect(days[0].status).toBe("unlogged");
    expect(days[0].totals).toBeNull();
    expect(days[1].status).toBe("partial");
    expect(days[2].status).toBe("complete");

    const summary = summarizeCompleteDays(days);
    expect(summary.completeCount).toBe(1);
    expect(summary.partialCount).toBe(1);
    expect(summary.unloggedCount).toBe(1);
    expect(summary.averageCalories).toBe(2200);
    expect(summary.averageProtein).toBe(150);
  });

  it("persists markDayComplete and reopenDayAsPartial explicitly", async () => {
    expect(resolveDiaryDayStatus(undefined, 0)).toBe("unlogged");
    expect(resolveDiaryDayStatus(undefined, 2)).toBe("partial");

    await markDayComplete("2026-10-20");
    let map = await getDayStatusMap();
    expect(resolveDiaryDayStatus(map["2026-10-20"], 2)).toBe("complete");

    await reopenDayAsPartial("2026-10-20");
    map = await getDayStatusMap();
    expect(resolveDiaryDayStatus(map["2026-10-20"], 2)).toBe("partial");
  });

  it("preserves historical target comparisons when today's target changes", () => {
    const m1: Meal = { id: "a", name: "Meal 1", timestamp: "2026-10-18T12:00:00Z", calories: 2000 };
    const m2: Meal = { id: "b", name: "Meal 2", timestamp: "2026-10-20T12:00:00Z", calories: 1900 };
    const records = buildRecords([m1, m2], {}, {});

    const days = recentDays(3, "2026-10-20", records, {
      kcal: 1900,
      cardioReturn: 0,
      targetHistory: [
        {
          effectiveDate: "2026-10-01",
          kcal: 2400,
          protein: 150,
          split: "45,25",
          cardioReturn: 0,
          weeklyRate: 0,
          recordedAt: "2026-10-01T00:00:00Z",
        },
        {
          effectiveDate: "2026-10-20",
          kcal: 1900,
          protein: 150,
          split: "45,25",
          cardioReturn: 0,
          weeklyRate: -0.5,
          recordedAt: "2026-10-20T00:00:00Z",
        },
      ],
    });

    expect(days[0].budget).toBe(2400);
    expect(days[1].budget).toBe(2400);
    expect(days[2].budget).toBe(1900);
  });

  it("distinguishes known zero, partial, and unknown micronutrient coverage", () => {
    const coverage = nutrientCoverageFor([
      { id: "1", name: "A", timestamp: "2026-10-20T08:00:00Z", fiber: 0, sodium: 100 },
      { id: "2", name: "B", timestamp: "2026-10-20T12:00:00Z", fiber: 5 },
    ]);

    expect(coverage.fiber).toBe("known");
    expect(coverage.sodium).toBe("partial");
    expect(coverage.iron).toBe("unknown");
    expect(coverage.calcium).toBe("unknown");
  });

  it("persists the exact 3-choice satiety answer across reads", async () => {
    await toggleFeel("2026-10-20", "Breakfast", 2);
    const map = await getFeelMap();
    expect(map["2026-10-20"]?.Breakfast).toBe(2);
  });
});
