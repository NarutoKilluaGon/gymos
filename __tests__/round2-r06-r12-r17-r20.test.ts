import type { DescriptionAiProvider } from "@/services/meal-description-ai-provider";
import { FEEL_OPTIONS } from "@/services/nourish/format";
import type { DayView } from "@/services/nourish/insights";
import { resolveSegmentItems } from "@/services/nourish/resolve-log";
import { buildWeeklyRead } from "@/services/nourish/weekly-read";

const makeDay = (
  key: string,
  status: DayView["status"],
  calories: number,
  protein = 120,
): DayView => ({
  key,
  status,
  budget: 2200,
  record: null,
  totals: {
    calories,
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

describe("Round Two R12, R17, R20", () => {
  it("R12: buildWeeklyRead excludes partial days so incomplete weekends never skew insights", () => {
    const days: DayView[] = [
      makeDay("2026-10-12", "complete", 2200),
      makeDay("2026-10-13", "complete", 2150),
      makeDay("2026-10-17", "partial", 350, 15), // Saturday breakfast only!
      makeDay("2026-10-18", "partial", 400, 20), // Sunday breakfast only!
    ];

    const read = buildWeeklyRead({
      days,
      settings: { kcal: 2200, protein: 140, weeklyRate: 0 },
      weightSlope: null,
    });

    expect(read.basedOnDays).toBe(2);
    expect(read.summary).toContain("2 complete days");
    expect(read.summary).toContain("2 partial days excluded");
    expect(read.actions).toEqual([]);
  });

  it("R17: resolveSegmentItems preserves ALL valid foods returned by a multi-food AI response", async () => {
    const provider: DescriptionAiProvider = {
      estimate: jest.fn().mockResolvedValue({
        foods: [
          {
            name: "Mystic Noodle Bowl",
            estimatedAmount: 1,
            unit: "bowl",
            calories: 340,
            protein: 14,
            carbs: 48,
            fat: 10,
            confidence: 0.6,
          },
          {
            name: "Spiced Crispy Tofu",
            estimatedAmount: 100,
            unit: "g",
            calories: 180,
            protein: 16,
            carbs: 8,
            fat: 9,
            confidence: 0.65,
          },
        ],
      }),
    };

    const items = await resolveSegmentItems("noodle bowl and tofu", provider);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("Mystic Noodle Bowl");
    expect(items[1].name).toBe("Spiced Crispy Tofu");
    expect(items[0].provenance?.category).toBe("ai_estimate");
    expect(items[1].provenance?.category).toBe("ai_estimate");
  });

  it("R20: FEEL_OPTIONS provides exactly 3 choices matching storage values 1 | 2 | 3", () => {
    expect(FEEL_OPTIONS).toHaveLength(3);
    expect(FEEL_OPTIONS.map((o) => o.value)).toEqual([1, 2, 3]);
    expect(FEEL_OPTIONS.map((o) => o.label)).toEqual([
      "Still hungry",
      "Just right",
      "Too full",
    ]);
  });
});
