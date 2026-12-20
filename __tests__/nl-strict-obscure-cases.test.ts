import AsyncStorage from "@react-native-async-storage/async-storage";

import { getEffectiveTargetForDate } from "@/services/data-contract";
import { parseLeadingQuantity } from "@/services/meal-description-parsing";
import { estimateCardio, looksLikeCardio } from "@/services/nourish/cardio";
import {
  classifyMixedInput,
  estimateCardioSegments,
} from "@/services/nourish/intent-classifier";
import {
  getNourishSettings,
  saveNourishSettings,
} from "@/storage/repositories/nourish-settings";

describe("Strict & obscure NL cases (Nourish + Cardio + P0 fixes)", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  describe("Obscure nutrition quantities & modifiers", () => {
    it("extracts (raw)/(cooked) state hints cleanly without polluting food name", () => {
      expect(parseLeadingQuantity("200g rice (cooked)")).toMatchObject({
        name: "rice",
        amount: 200,
        unit: "g",
        state: "cooked",
      });
      expect(parseLeadingQuantity("150g chicken (raw)")).toMatchObject({
        name: "chicken",
        amount: 150,
        unit: "g",
        state: "raw",
      });
    });

    it("handles dozen, half a dozen, and pair idioms", () => {
      expect(parseLeadingQuantity("half a dozen eggs")).toMatchObject({
        name: "eggs",
        amount: 6,
      });
      expect(parseLeadingQuantity("dozen bananas")).toMatchObject({
        name: "bananas",
        amount: 12,
      });
      expect(parseLeadingQuantity("2 dozen eggs")).toMatchObject({
        name: "eggs",
        amount: 24,
      });
      expect(parseLeadingQuantity("pair of boiled eggs")).toMatchObject({
        name: "boiled eggs",
        amount: 2,
      });
    });

    it("handles nested multipliers ('2 x 200ml milk', '2 bowls of 150g dal', '3x roti')", () => {
      expect(parseLeadingQuantity("2 x 200ml milk")).toMatchObject({
        name: "milk",
        amount: 400,
        unit: "ml",
      });
      expect(parseLeadingQuantity("2 bowls of 150g dal")).toMatchObject({
        name: "dal",
        amount: 300,
        unit: "g",
      });
      expect(parseLeadingQuantity("3x roti")).toMatchObject({
        name: "roti",
        amount: 3,
      });
    });

    it("flags ranges honestly instead of pretending certainty", () => {
      expect(parseLeadingQuantity("2-3 rotis")).toMatchObject({
        name: "rotis",
        amount: 2.5,
        isRange: true,
        rangeMin: 2,
        rangeMax: 3,
      });
      expect(parseLeadingQuantity("100-150g paneer")).toMatchObject({
        name: "paneer",
        amount: 125,
        unit: "g",
        isRange: true,
        rangeMin: 100,
        rangeMax: 150,
      });
    });

    it("flags vague quantities ('few almonds', 'splash of milk') as ambiguousQuantity", () => {
      expect(parseLeadingQuantity("few almonds")).toMatchObject({
        name: "almonds",
        ambiguousQuantity: true,
      });
      expect(parseLeadingQuantity("a splash of milk")).toMatchObject({
        name: "milk",
        ambiguousQuantity: true,
      });
    });

    it("extracts explicit calorie annotations without mistaking them for counts", () => {
      expect(parseLeadingQuantity("protein bar 200 kcal")).toMatchObject({
        name: "protein bar",
        explicitKcal: 200,
      });
      expect(parseLeadingQuantity("shake (180 cal)")).toMatchObject({
        name: "shake",
        explicitKcal: 180,
      });
    });

    it("protects branded numeric dish names and rejects zero/negative quantities", () => {
      expect(parseLeadingQuantity("7up").name).toBe("7up");
      expect(parseLeadingQuantity("50-50 biscuits").name).toBe("50-50 biscuits");
      expect(parseLeadingQuantity("-2 eggs").invalidQuantity).toBe(true);
      expect(parseLeadingQuantity("0 rotis").invalidQuantity).toBe(true);
    });
  });

  describe("Obscure cardio & mixed-intent inputs", () => {
    it("separates mixed food + cardio in one line without dropping either", () => {
      const res = classifyMixedInput("100g chicken, 30 min walk");
      expect(res.kind).toBe("mixed");
      expect(res.foodSegments).toEqual(["100g chicken"]);
      expect(res.cardioSegments).toEqual(["30 min walk"]);
    });

    it("rejects non-cardio false positives containing cardio stems", () => {
      expect(looksLikeCardio("runny eggs")).toBe(false);
      expect(looksLikeCardio("walking tacos")).toBe(false);
      expect(looksLikeCardio("cycling club meeting")).toBe(false);
    });

    it("parses meters for swimming/running and H:MM colon duration", () => {
      const swim = estimateCardio("1000m swim", 70);
      expect(swim?.distanceKm).toBe(1);

      const colonRun = estimateCardio("1:15 run", 70);
      expect(colonRun?.minutes).toBe(75);
    });

    it("rejects negative and absurd cardio durations/distances", () => {
      expect(estimateCardio("-20 min walk", 70)).toBeNull();
      expect(estimateCardio("999 hr run", 70)).toBeNull();
      expect(estimateCardio("500 km walk", 70)).toBeNull();
      expect(estimateCardio("0 min walk", 70)).toBeNull();
    });

    it("estimates multi-activity cardio segments individually", () => {
      const segs = estimateCardioSegments("10 min cycling + 20 min walk", 70);
      expect(segs).toHaveLength(2);
      expect(segs[0].minutes).toBe(10);
      expect(segs[1].minutes).toBe(20);
    });
  });

  describe("P0.4: saveNourishSettings preserves prior target even when bypassing withChange", () => {
    it("snapshots previous target dated yesterday before overwriting", async () => {
      const base = await getNourishSettings();
      const origKcal = base.kcal;

      const updated = await saveNourishSettings({
        ...base,
        kcal: origKcal + 400,
      });

      const yesterday = new Date(Date.now() - 86_400_000);
      const fmt = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

      expect(getEffectiveTargetForDate(updated, fmt(yesterday)).kcal).toBe(origKcal);
      expect(getEffectiveTargetForDate(updated, fmt(new Date())).kcal).toBe(origKcal + 400);
    });
  });
});
