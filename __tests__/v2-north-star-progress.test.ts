import { northStarProgress } from "@/services/north-star-progress";
import type { Measurement, NorthStar } from "@/types/gymos";

const goal: NorthStar = { title: "Waist", why: "", lastChangedAt: "2026-12-01", metric: "waist", unit: "in", baseline: 24, targetValue: 21 };
const reading = (value: number, unit: Measurement["unit"] = "in"): Measurement => ({ id: "a", type: "waist", value, unit, timestamp: "2026-12-20T12:00:00Z" });

test("latest measurement drives both headlines, converting compatible units", () => {
  expect(northStarProgress(goal, [reading(55.88, "cm")])).toMatchObject({ headline: "22.0 to 21 in", remaining: 1 });
});
test("missing and incompatible measurements do not invent zero", () => {
  expect(northStarProgress(goal, [])).toBeNull();
  expect(northStarProgress(goal, [reading(70, "kg")])).toBeNull();
  expect(northStarProgress(null, [])).toBeNull();
});
test("direction follows target relative to starting point", () => {
  expect(northStarProgress({ ...goal, baseline: 20, targetValue: 24 }, [reading(22)])?.remaining).toBe(2);
  expect(northStarProgress(goal, [reading(20)])?.remaining).toBe(0);
});
