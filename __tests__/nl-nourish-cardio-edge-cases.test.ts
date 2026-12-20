import {
  matchOrFuzzyUnit,
  parseLeadingQuantity,
  splitDescriptionSegments,
} from "@/services/meal-description-parsing";
import { estimateCardio, looksLikeCardio } from "@/services/nourish/cardio";

describe("Natural language Nourish + Cardio edge cases", () => {
  describe("Cardio detection & duration/distance parsing", () => {
    it("does NOT hijack food logged around a workout as cardio", () => {
      expect(looksLikeCardio("1 cup oats after workout")).toBe(false);
      expect(looksLikeCardio("protein shake post run")).toBe(false);
      expect(looksLikeCardio("2 bananas before gym")).toBe(false);
      expect(looksLikeCardio("200g chicken after my walk")).toBe(false);
    });

    it("does NOT route negated cardio statements to cardio logging", () => {
      expect(looksLikeCardio("didn't walk today")).toBe(false);
      expect(looksLikeCardio("no cardio today")).toBe(false);
      expect(looksLikeCardio("skipped run")).toBe(false);
    });

    it("does NOT falsely trigger cardio on bare food terms like 'floor cake'", () => {
      expect(looksLikeCardio("1 floor cake")).toBe(false);
      expect(looksLikeCardio("two step brownie")).toBe(false);
    });

    it("still detects genuine cardio including '5k run' and '10k steps'", () => {
      expect(looksLikeCardio("5k run")).toBe(true);
      expect(looksLikeCardio("10k steps")).toBe(true);
      expect(looksLikeCardio("1 hr 30 min walk")).toBe(true);
    });

    it("sums hours AND minutes in compound durations ('1 hr 30 min walk' = 90 min)", () => {
      const est = estimateCardio("1 hr 30 min walk", 70);
      expect(est).not.toBeNull();
      expect(est?.minutes).toBe(90);
    });

    it("parses shorthand '5k run' as 5 km distance", () => {
      const est = estimateCardio("5k run", 70);
      expect(est).not.toBeNull();
      expect(est?.distanceKm).toBe(5);
    });
  });

  describe("Food segment splitting & quantity parsing", () => {
    it("strips explicit meal-slot phrases so Food DB / AI gets clean food names", () => {
      expect(splitDescriptionSegments("2 eggs for breakfast")).toEqual(["2 eggs"]);
      expect(splitDescriptionSegments("dinner: dal chawal")).toEqual(["dal chawal"]);
      expect(splitDescriptionSegments("lunch - 150g paneer")).toEqual(["150g paneer"]);
    });

    it("keeps combined dishes together instead of splitting on 'and'", () => {
      expect(splitDescriptionSegments("mac and cheese")).toEqual(["mac cheese"]);
      expect(splitDescriptionSegments("bread and butter")).toEqual(["bread butter"]);
      expect(splitDescriptionSegments("peanut butter and jelly")).toEqual([
        "peanut butter jelly",
      ]);
      expect(splitDescriptionSegments("butter chicken and naan")).toEqual([
        "butter chicken naan",
      ]);
    });

    it("keeps qualifier phrases like 'coffee with no sugar' intact", () => {
      expect(splitDescriptionSegments("coffee with no sugar")).toEqual([
        "coffee with no sugar",
      ]);
      expect(splitDescriptionSegments("curd with less salt")).toEqual([
        "curd with less salt",
      ]);
    });

    it("does NOT turn short food words into units via fuzzy matching", () => {
      expect(matchOrFuzzyUnit("plant")).toBeNull();
      expect(matchOrFuzzyUnit("grass")).toBeNull();
      expect(matchOrFuzzyUnit("boil")).toBeNull();
      expect(matchOrFuzzyUnit("soup")).toBeNull();
      expect(matchOrFuzzyUnit("tablespon")).toBe("tablespoon");
      expect(matchOrFuzzyUnit("katoris")).toBe("katoris");
    });

    it("parses trailing and fractional quantities accurately", () => {
      expect(parseLeadingQuantity("paneer 100g")).toEqual({
        name: "paneer",
        amount: 100,
        unit: "g",
      });
      expect(parseLeadingQuantity("1.5 tbsp ghee")).toEqual({
        name: "ghee",
        amount: 1.5,
        unit: "tbsp",
      });
    });
  });
});
