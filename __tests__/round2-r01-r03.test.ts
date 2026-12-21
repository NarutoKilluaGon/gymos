import AsyncStorage from "@react-native-async-storage/async-storage";

import { splitDescriptionSegments } from "@/services/meal-description-parsing";
import { saveDraft } from "@/services/nourish/diary";
import { clearAiCacheMemory, resolveStage1 } from "@/services/nourish/resolve-log";
import {
  addSavedFood,
  getSavedFoods,
  rememberFoods,
} from "@/storage/repositories/saved-foods";

describe("Round Two R01–R03: Stable food bases, cache scaling & parser facts", () => {
  beforeEach(async () => {
    clearAiCacheMemory();
    await AsyncStorage.clear();
  });

  it("R01: logging 150 g of a 300 kcal / 100 g food repeatedly ALWAYS gives 450 kcal (never 675)", async () => {
    await addSavedFood(
      "Test Paneer",
      { calories: 300, protein: 20, carbs: 4, fat: 22 },
      undefined,
      {
        qty: "100 g",
        basis: { kind: "per_100g" },
        confidence: 0.9,
        provenance: { category: "food_database", portionQuality: "weighed" },
      },
    );

    for (let i = 0; i < 3; i++) {
      const savedList = await getSavedFoods();
      const { resolutions } = await resolveStage1(["150 g Test Paneer"], savedList);
      expect(resolutions[0].status).toBe("matched");
      const item = resolutions[0].item!;
      expect(item.calories).toBeCloseTo(450, 2);

      await saveDraft({
        items: [item],
        slot: "Lunch",
        at: "13:00",
        dayKey: "2026-10-20",
      });

      const after = (await getSavedFoods()).find((f) => f.name === "Test Paneer");
      expect(after?.calories).toBe(300);
      expect(after?.qty).toBe("100 g");
      expect(after?.lastPortionQty).toBe("150 g");
    }
  });

  it("R10: remembering a food with unknown iron does NOT retain stale iron from an earlier entry", async () => {
    await rememberFoods([
      { name: "Tomato Soup", qty: "1 bowl", calories: 120, protein: 3, carbs: 18, fat: 4, iron: 2.5 },
    ]);
    await rememberFoods([
      { name: "Tomato Soup", qty: "1 bowl", calories: 150, protein: 4, carbs: 20, fat: 5 },
    ]);

    const soup = (await getSavedFoods()).find((f) => f.name === "Tomato Soup");
    expect(soup?.calories).toBe(150);
    expect(soup?.iron).toBeUndefined();
  });

  it("R02: cached 1 bowl stew scales to 600 kcal when user asks for 2 bowls", async () => {
    await AsyncStorage.setItem(
      "@gymos/ai-estimate-cache",
      JSON.stringify({
        "test stew|bowl": {
          name: "Test Stew",
          qty: "1 bowl",
          calories: 300,
          protein: 15,
          carbs: 30,
          fat: 12,
          confidence: 0.6,
          multiplier: 1,
          source: "ai",
        },
      }),
    );

    const { resolutions } = await resolveStage1(["2 bowls test stew"], []);
    expect(resolutions[0].status).toBe("estimated");
    expect(resolutions[0].item?.calories).toBeCloseTo(600, 2);
    expect(resolutions[0].item?.protein).toBeCloseTo(30, 2);
  });

  it("R03: honors invalidQuantity (-2 eggs, 0 rotis) and ambiguousQuantity (few almonds)", async () => {
    const { resolutions } = await resolveStage1(
      ["-2 eggs", "0 rotis", "few almonds"],
      [],
    );
    expect(resolutions[0].status).toBe("needs-input");
    expect(resolutions[0].item).toBeUndefined();
    expect(resolutions[1].status).toBe("needs-input");
    expect(resolutions[1].item).toBeUndefined();
    expect(resolutions[2].status).toBe("needs-input");
    expect(resolutions[2].item).toBeUndefined();
  });

  it("R03: keeps thousands separators intact ('1,000 g rice', '10,000 steps')", () => {
    expect(splitDescriptionSegments("1,000 g rice")).toEqual(["1000 g rice"]);
    expect(splitDescriptionSegments("10,000 steps")).toEqual(["10000 steps"]);
  });

  it("R03: preserves explicit user kcal override ('1 banana 200 kcal' stays 200 kcal)", async () => {
    const { resolutions } = await resolveStage1(["1 banana 200 kcal"], []);
    expect(resolutions[0].item?.calories).toBe(200);
    expect(resolutions[0].item?.assumption).toContain("200 kcal");
  });

  it("R03: keeps range warning on '2-3 rotis'", async () => {
    const { resolutions } = await resolveStage1(["2-3 rotis"], []);
    expect(resolutions[0].item?.assumption).toContain("Range 2–3");
  });

  it("R03: respects (raw) state hint for '200 g rice (raw)' (not cooked rice 260 kcal)", async () => {
    const { resolutions } = await resolveStage1(["200 g rice (raw)"], []);
    expect(resolutions[0].status).toBe("matched");
    expect(resolutions[0].item?.name.toLowerCase()).toContain("raw");
    expect(resolutions[0].item?.calories).toBeGreaterThan(500);
  });

  it("R03: consumes explicit personal servingMassG on a per_100g food without changing the base", async () => {
    await addSavedFood(
      "Paneer Block",
      { calories: 300, protein: 20, carbs: 4, fat: 22 },
      undefined,
      {
        qty: "100 g",
        basis: { kind: "per_100g", servingMassG: 150, label: "1 serving (150 g)" },
      },
    );
    const saved = await getSavedFoods();
    const { resolutions } = await resolveStage1(["1 serving Paneer Block"], saved);
    expect(resolutions[0].status).toBe("matched");
    expect(resolutions[0].item?.calories).toBeCloseTo(450, 2);
  });
});
