import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  copySelectedMeals,
  previewRepeatDayMeals,
  savePersonalPortion,
} from "@/services/nourish/diary";
import {
  buildMultiAddDrafts,
  rankUsualFoods,
} from "@/services/nourish/recent-foods";
import { getMealsForDate } from "@/storage/repositories/meals";
import { getDayStatusMap } from "@/storage/repositories/nourish-day-status";
import { getSavedFoods } from "@/storage/repositories/saved-foods";
import type { Meal } from "@/types/gymos";

const mkMeal = (id: string, name: string, qty: string, cal: number, ts: string): Meal => ({
  id,
  name,
  qty,
  calories: cal,
  protein: 10,
  carbs: 20,
  fat: 5,
  timestamp: ts,
  slot: "Breakfast",
  confidence: 0.7,
});

describe("Step 08: Nourish usual meals first", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("ranks usual foods by local frequency + recency with plain reasons, pin, and hide", () => {
    const meals: Meal[] = [
      mkMeal("1", "Eggs", "2 eggs", 140, "2026-10-18T08:00:00Z"),
      mkMeal("2", "Eggs", "2 eggs", 140, "2026-10-19T08:00:00Z"),
      mkMeal("3", "Eggs", "2 eggs", 140, "2026-10-20T08:00:00Z"),
      mkMeal("4", "Roti", "1 roti", 100, "2026-10-20T08:00:00Z"),
      mkMeal("5", "Curd", "1 bowl", 90, "2026-10-19T08:00:00Z"),
    ];

    const ranked = rankUsualFoods(meals, "2026-10-20", {
      pinnedKeys: new Set([JSON.stringify(["curd", "1 bowl"])]),
      hiddenKeys: new Set([JSON.stringify(["roti", "1 roti"])]),
    });

    expect(ranked).toHaveLength(2);
    expect(ranked[0].meal.name).toBe("Curd");
    expect(ranked[0].reason).toBe("Pinned");
    expect(ranked[1].meal.name).toBe("Eggs");
    expect(ranked[1].reason).toBe("Logged 3× recently");
  });

  it("multi-add lets user log same breakfast with one less roti accurately", () => {
    const eggs = mkMeal("1", "Eggs", "2 eggs", 140, "2026-10-19T08:00:00Z");
    const roti = mkMeal("2", "Roti", "3 rotis", 300, "2026-10-19T08:00:00Z");
    const curd = mkMeal("3", "Curd", "1 bowl", 90, "2026-10-19T08:00:00Z");

    const drafts = buildMultiAddDrafts([
      { meal: eggs, multiplier: 1 },
      { meal: roti, multiplier: 2 / 3 },
      { meal: curd, multiplier: 1 },
    ]);

    expect(drafts).toHaveLength(3);
    expect(drafts[0].calories).toBe(140);
    expect(drafts[1].calories).toBeCloseTo(200, 2);
    expect(drafts[2].calories).toBe(90);
  });

  it("previewRepeatDayMeals flags duplicates and copySelectedMeals keeps destination day partial", async () => {
    const source = [
      mkMeal("s1", "Eggs", "2 eggs", 140, "2026-10-19T08:00:00Z"),
      mkMeal("s2", "Roti", "2 rotis", 200, "2026-10-19T08:00:00Z"),
    ];
    const destExisting = [
      mkMeal("d1", "Eggs", "2 eggs", 140, "2026-10-20T08:00:00Z"),
    ];

    const preview = previewRepeatDayMeals(source, destExisting, "2026-10-20");
    expect(preview[0].destinationDayKey).toBe("2026-10-20");
    expect(preview[0].isPossibleDuplicate).toBe(true);
    expect(preview[1].isPossibleDuplicate).toBe(false);

    await copySelectedMeals([source[1]], "2026-10-20");
    const savedMeals = await getMealsForDate("2026-10-20");
    expect(savedMeals).toHaveLength(1);
    expect(savedMeals[0].name).toBe("Roti");

    const status = await getDayStatusMap();
    expect(status["2026-10-20"]?.status).toBe("partial");
  });

  it("saves personal household portion (My katori) with honest provenance", async () => {
    const katori = await savePersonalPortion({
      name: "Dal",
      label: "My katori",
      servingMassG: 180,
      calories: 160,
      protein: 9,
      carbs: 24,
      fat: 3,
    });

    expect(katori.qty).toBe("My katori");
    expect(katori.basis?.servingMassG).toBe(180);
    expect(katori.provenance?.category).toBe("user_entered");
    expect(katori.provenance?.portionQuality).toBe("measured_serving");

    const all = await getSavedFoods();
    expect(all.some((f) => f.id === katori.id)).toBe(true);
  });
});
