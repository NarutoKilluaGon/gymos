import { recentFoods, recentFoodToDraft } from "@/services/nourish/recent-foods";
import { draftToNewMeal } from "@/services/nourish/diary";
import type { Meal } from "@/types/gymos";
import { timestampForKey } from "@/utils/date";

const meal = (id: string, day: string, extra: Partial<Meal> = {}): Meal => ({
  id, name: "Dal", qty: "1 bowl", calories: 210, protein: 12, carbs: 30, fat: 5,
  timestamp: timestampForKey(day, "12:00"), confidence: 0.55, fiber: 6, sodium: 120,
  ...extra,
});

it("keeps the newest matching food and portion without changing history", () => {
  const older = meal("old", "2026-12-17");
  const newer = meal("new", "2026-12-19", { name: " dal ", calories: 230 });
  const otherPortion = meal("large", "2026-12-18", { qty: "2 bowls" });
  const entries = [older, newer, otherPortion];
  expect(recentFoods(entries, "2026-12-20").map((m) => m.id)).toEqual(["new", "large"]);
  expect(entries).toEqual([older, newer, otherPortion]);
});

it("limits choices to six and excludes future and old logs", () => {
  const entries = Array.from({ length: 9 }, (_, i) => meal(String(i), `2026-12-${10 + i}`, { name: `Food ${i}` }));
  expect(recentFoods(entries, "2026-12-20").map((m) => m.id)).toEqual(["8", "7", "6", "5", "4", "3"]);
  expect(recentFoods([meal("future", "2026-12-21"), meal("old", "2026-11-20"), meal("edge", "2026-11-21")], "2026-12-20").map((m) => m.id)).toEqual(["edge"]);
  expect(recentFoods(entries, "2026-12-12").map((m) => m.id)).toEqual(["2", "1", "0"]);
});

it("does not turn incomplete nutrition or combined meals into individual food shortcuts", () => {
  expect(recentFoods([
    meal("missing", "2026-12-19", { protein: undefined }),
    meal("invalid", "2026-12-19", { calories: NaN }),
    meal("negative", "2026-12-19", { fat: -1 }),
    meal("date", "2026-12-19", { timestamp: "invalid" }),
    meal("blank", "2026-12-19", { name: " " }),
    meal("combined", "2026-12-19", { foods: [{ name: "Dal", calories: 210, protein: 12, carbs: 30, fat: 5 }] }),
  ], "2026-12-20")).toEqual([]);
});

it("preserves macros, micronutrients and estimate confidence when changing portion", () => {
  const original = meal("original", "2026-12-19");
  const draft = recentFoodToDraft(original);
  expect(draft).toMatchObject({ calories: 210, protein: 12, fiber: 6, sodium: 120, confidence: 0.55, multiplier: 1, source: "recent" });
  const entry = draftToNewMeal({ ...draft, multiplier: 2 }, "Dinner", timestampForKey("2026-12-20", "20:00"));
  expect(entry.macros).toMatchObject({ calories: 420, protein: 24, fiber: 12, sodium: 240 });
  expect(entry.confidence).toBe(0.55);
  expect(original.calories).toBe(210);
});
