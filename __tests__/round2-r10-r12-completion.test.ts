import { buildWeeklyRead } from "@/services/nourish/weekly-read";
import { recentFoodToDraft } from "@/services/nourish/recent-foods";
import type { DayView } from "@/services/nourish/insights";
import type { Meal } from "@/types/gymos";

const mkDay = (
  key: string,
  protein: number,
  proteinTarget: number,
): DayView => ({
  key,
  status: "complete",
  budget: 2200,
  proteinTarget,
  record: null,
  totals: {
    calories: 2100,
    protein,
    carbs: 200,
    fat: 65,
    fiber: 25,
    sodium: 1800,
    calcium: 700,
    iron: 12,
    uncertainty: 0,
  },
});

describe("Round Two R10 & R12 completion checks", () => {
  it("R10: recentFoodToDraft preserves provenance, basis, recipe identity/version, and nutrient coverage", () => {
    const meal: Meal = {
      id: "m1",
      name: "My Dal",
      timestamp: "2026-10-20T13:00:00Z",
      qty: "1 bowl",
      calories: 260,
      protein: 14,
      carbs: 34,
      fat: 7,
      confidence: 0.55,
      provenance: { category: "ai_estimate", portionQuality: "user_estimate" },
      basis: { kind: "per_serving", servingMassG: 180, label: "1 bowl", state: "cooked" },
      recipeId: "rec-dal",
      recipeVersion: 2,
      nutrientCoverage: { iron: "partial" },
    };

    const draft = recentFoodToDraft(meal);
    expect(draft.confidence).toBeCloseTo(0.55, 4);
    expect(draft.provenance).toEqual(meal.provenance);
    expect(draft.basis).toEqual(meal.basis);
    expect(draft.recipeId).toBe("rec-dal");
    expect(draft.recipeVersion).toBe(2);
    expect(draft.nutrientCoverage).toEqual({ iron: "partial" });
  });

  it("R12: buildWeeklyRead compares protein against each day's historical proteinTarget", () => {
    const read = buildWeeklyRead({
      days: [
        mkDay("2026-10-15", 120, 120),
        mkDay("2026-10-16", 120, 120),
        mkDay("2026-10-17", 120, 120),
      ],
      // Today's target jumped to 200g, but older days had a 120g target.
      settings: { kcal: 2500, protein: 200, weeklyRate: 0.25 },
      weightSlope: null,
    });

    expect(read.summary).toContain("against your 120g target");
    expect(read.actions.some((a) => a.do.includes("protein"))).toBe(false);
  });
});
