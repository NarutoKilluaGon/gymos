import { exerciseDisplayName } from "@/services/exercise-display-name";

test("records resolve both core and library IDs", () => {
  expect(exerciseDisplayName("bp", "bp")).toBe("Bench Press");
  expect(exerciseDisplayName("lib-ab-wheel", "lib-ab-wheel")).toBe("Ab Wheel");
  expect(exerciseDisplayName("lib-dumbbell-bench-press")).toBe("Dumbbell Bench Press");
});
test("unknown records retain custom names or use a readable fallback", () => {
  expect(exerciseDisplayName("custom-1", "My lift")).toBe("My lift");
  expect(exerciseDisplayName("lib-new-lift")).toBe("New Lift");
  expect(exerciseDisplayName("")).toBe("Exercise");
});
