import {
  clampCalories,
  clampWeeklyRate,
  MIN_CALORIE_TARGET,
  MAX_CALORIE_TARGET,
} from "@/services/nourish/targets";

describe("Safe Targets Clamping & Floors", () => {
  describe("clampCalories", () => {
    it("clamps calorie targets below 1,200 kcal to 1,200 with safety message", () => {
      const res = clampCalories(850);
      expect(res.clamped).toBe(true);
      expect(res.kcal).toBe(MIN_CALORIE_TARGET);
      expect(res.message).toBe("Capped at 1,200 kcal for safety.");
    });

    it("allows calorie targets at or above 1,200 up to 8,000 kcal", () => {
      const resExact = clampCalories(1200);
      expect(resExact.clamped).toBe(false);
      expect(resExact.kcal).toBe(1200);

      const resMid = clampCalories(2450);
      expect(resMid.clamped).toBe(false);
      expect(resMid.kcal).toBe(2450);

      const resMax = clampCalories(8000);
      expect(resMax.clamped).toBe(false);
      expect(resMax.kcal).toBe(8000);
    });

    it("clamps calorie targets above 8,000 kcal to 8,000 with safety message", () => {
      const res = clampCalories(9500);
      expect(res.clamped).toBe(true);
      expect(res.kcal).toBe(MAX_CALORIE_TARGET);
      expect(res.message).toBe("Capped at 8,000 kcal for safety.");
    });
  });

  describe("clampWeeklyRate", () => {
    it("allows weekly rate within 1% of body weight", () => {
      // 70 kg body weight -> 1% = 0.7 kg / week
      const res = clampWeeklyRate(-0.5, 70);
      expect(res.clamped).toBe(false);
      expect(res.rateKg).toBe(-0.5);
    });

    it("clamps weekly rate exceeding 1% of body weight", () => {
      // 70 kg body weight -> 1% = 0.7 kg / week
      const resDeficit = clampWeeklyRate(-1.5, 70);
      expect(resDeficit.clamped).toBe(true);
      expect(resDeficit.rateKg).toBe(-0.7);
      expect(resDeficit.message).toContain("1% bodyweight");

      const resSurplus = clampWeeklyRate(1.2, 70);
      expect(resSurplus.clamped).toBe(true);
      expect(resSurplus.rateKg).toBe(0.7);
    });
  });
});
