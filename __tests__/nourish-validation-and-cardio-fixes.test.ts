import { estimateCardio } from "@/services/nourish/cardio";
import { validateFoodMacros } from "@/services/nourish/validation";

describe("validateFoodMacros", () => {
  it("accepts realistic food macros silently", () => {
    const res = validateFoodMacros({
      calories: 420,
      protein: 18,
      carbs: 28,
      fat: 26,
    });
    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.warning).toBeUndefined();
  });

  it("blocks impossible outlier numbers like 65454 kcal or 4654564g protein", () => {
    const res = validateFoodMacros({
      calories: 65454,
      protein: 4654564,
      carbs: 4535,
      fat: 2222,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it("blocks negative or NaN values", () => {
    expect(
      validateFoodMacros({ calories: -10, protein: 0, carbs: 0, fat: 0 }).ok,
    ).toBe(false);
    expect(
      validateFoodMacros({ calories: Number.NaN, protein: 10, carbs: 10, fat: 5 }).ok,
    ).toBe(false);
  });

  it("warns on Atwater 4-4-9 mismatch without hard-blocking", () => {
    const res = validateFoodMacros({
      calories: 120,
      protein: 20,
      carbs: 20,
      fat: 30,
    });
    expect(res.ok).toBe(true);
    expect(res.expectedCalories).toBe(430);
    expect(res.warning).toContain("430");
  });
});

describe("estimateCardio speed & stair round-trip fixes", () => {
  it("scales cycling calories differently across speeds", () => {
    const slow = estimateCardio("cycled 30 min at 20 km/h", 61);
    const fast = estimateCardio("cycled 30 min at 30 km/h", 61);
    expect(slow).not.toBeNull();
    expect(fast).not.toBeNull();
    expect(fast!.kcal).toBeGreaterThan(slow!.kcal);

    const slowDist = estimateCardio("cycled 25 km at 15 km/h", 61);
    const fastDist = estimateCardio("cycled 25 km at 35 km/h", 61);
    expect(fastDist!.kcal).toBeGreaterThan(slowDist!.kcal);
  });

  it("distinguishes stair climb-only, descend-only, and round-trip", () => {
    const up = estimateCardio("19 floors up only", 61);
    const both = estimateCardio("19 floors up and down", 61);
    const down = estimateCardio("19 floors down", 61);
    expect(up).not.toBeNull();
    expect(both).not.toBeNull();
    expect(down).not.toBeNull();
    expect(both!.kcal).toBeGreaterThan(up!.kcal);
    expect(down!.kcal).toBeLessThan(up!.kcal);
    expect(both!.detail).toContain("climbed & descended");
    expect(up!.detail).toContain("climbed");
    expect(down!.detail).toContain("descended");
  });
});
