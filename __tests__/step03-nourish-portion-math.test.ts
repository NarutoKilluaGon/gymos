import {
  resolvePortionScale,
  scaleAllNutrients,
  scaleRecipeBatch,
  validatePortionAmount,
} from "@/services/nourish/portion-math";
import { resolveStage1 } from "@/services/nourish/resolve-log";
import type { SavedFood } from "@/storage/repositories/saved-foods";

describe("Step 03: Nourish portion maths", () => {
  it("food basis 100 g, eaten 150 g multiplies ALL known nutrients by 1.5", () => {
    const base = {
      calories: 100,
      protein: 10,
      carbs: 12,
      fat: 2,
      fiber: 4,
      sodium: 200,
      iron: undefined,
    };
    const scale = resolvePortionScale({
      basis: { kind: "per_100g" },
      eatenAmount: 150,
      eatenUnit: "g",
    });

    expect(scale.ok).toBe(true);
    if (!scale.ok) return;
    expect(scale.factor).toBeCloseTo(1.5, 6);

    const scaled = scaleAllNutrients(base, scale.factor);
    expect(scaled.calories).toBeCloseTo(150, 4);
    expect(scaled.protein).toBeCloseTo(15, 4);
    expect(scaled.fiber).toBeCloseTo(6, 4);
    expect(scaled.sodium).toBeCloseTo(300, 4);
    expect(scaled.iron).toBeUndefined();
  });

  it("serving basis 200 g, eaten 150 g multiplies ALL known nutrients by 0.75", () => {
    const base = { calories: 400, protein: 20, carbs: 40, fat: 16, calcium: 100 };
    const scale = resolvePortionScale({
      basis: { kind: "per_serving", servingMassG: 200, label: "1 bowl (200 g)" },
      eatenAmount: 150,
      eatenUnit: "g",
    });

    expect(scale.ok).toBe(true);
    if (!scale.ok) return;
    expect(scale.factor).toBeCloseTo(0.75, 6);

    const scaled = scaleAllNutrients(base, scale.factor);
    expect(scaled.calories).toBeCloseTo(300, 4);
    expect(scaled.calcium).toBeCloseTo(75, 4);
  });

  it("two servings then edit to one returns to one serving (no double scaling)", () => {
    const base = { calories: 250, protein: 12, carbs: 30, fat: 8 };
    const two = resolvePortionScale({
      basis: { kind: "per_serving" },
      eatenAmount: 2,
      eatenUnit: "serving",
    });
    const one = resolvePortionScale({
      basis: { kind: "per_serving" },
      eatenAmount: 1,
      eatenUnit: "serving",
    });

    expect(two.ok && one.ok).toBe(true);
    if (!two.ok || !one.ok) return;
    expect(scaleAllNutrients(base, two.factor).calories).toBe(500);
    expect(scaleAllNutrients(base, one.factor).calories).toBe(250);
  });

  it("bowl with unknown weight requesting 150 g asks for conversion instead of guessing", () => {
    const scale = resolvePortionScale({
      savedQty: "1 bowl",
      eatenAmount: 150,
      eatenUnit: "g",
    });

    expect(scale.ok).toBe(false);
    if (scale.ok) return;
    expect(scale.reason).toBe("needs_conversion");
  });

  it("missing iron stays unknown (undefined), genuine zero stays zero", () => {
    const scaled = scaleAllNutrients(
      { calories: 100, protein: 0, carbs: 20, fat: 0, iron: undefined },
      2,
    );
    expect(scaled.iron).toBeUndefined();
    expect(scaled.protein).toBe(0);
    expect(scaled.fat).toBe(0);
  });

  it("rejects g <-> ml without a supported conversion", () => {
    const scale = resolvePortionScale({
      basis: { kind: "per_100ml" },
      eatenAmount: 150,
      eatenUnit: "g",
    });
    expect(scale.ok).toBe(false);
    if (scale.ok) return;
    expect(scale.reason).toBe("incompatible_unit");
  });

  it("rejects negative, NaN, Infinity, and zero quantities", () => {
    expect(validatePortionAmount(-5).ok).toBe(false);
    expect(validatePortionAmount(Number.NaN).ok).toBe(false);
    expect(validatePortionAmount(Number.POSITIVE_INFINITY).ok).toBe(false);
    expect(validatePortionAmount(0).ok).toBe(false);
    expect(validatePortionAmount(1.5).ok).toBe(true);
  });

  it("180 g from a 900 g cooked recipe batch receives one fifth of known nutrients", () => {
    const result = scaleRecipeBatch({
      batchTotals: {
        calories: 1000,
        protein: 50,
        carbs: 120,
        fat: 30,
        fiber: 15,
        iron: undefined,
      },
      totalServings: 4,
      cookedWeightG: 900,
      eatenGrams: 180,
    });

    expect(result.ok).toBe(true);
    if (!result.ok || !result.nutrients) return;
    expect(result.factor).toBeCloseTo(0.2, 6);
    expect(result.nutrients.calories).toBeCloseTo(200, 4);
    expect(result.nutrients.protein).toBeCloseTo(10, 4);
    expect(result.nutrients.fiber).toBeCloseTo(3, 4);
    expect(result.nutrients.iron).toBeUndefined();
  });

  it("resolveStage1 scales saved food by resolved unit (macros + micros together)", async () => {
    const saved: SavedFood[] = [
      {
        id: "sf-oats",
        name: "My Oats",
        qty: "100 g",
        basis: { kind: "per_100g" },
        calories: 380,
        protein: 13,
        carbs: 66,
        fat: 7,
        fiber: 10,
        iron: 4,
        createdAt: "2026-10-01T00:00:00Z",
      },
    ];

    const { resolutions, unknownSegments } = await resolveStage1(
      ["150 g My Oats"],
      saved,
    );

    expect(unknownSegments).toHaveLength(0);
    expect(resolutions).toHaveLength(1);
    expect(resolutions[0].status).toBe("matched");
    const item = resolutions[0].item!;
    expect(item.calories).toBeCloseTo(570, 2);
    expect(item.protein).toBeCloseTo(19.5, 2);
    expect(item.fiber).toBeCloseTo(15, 2);
    expect(item.iron).toBeCloseTo(6, 2);
  });
});
