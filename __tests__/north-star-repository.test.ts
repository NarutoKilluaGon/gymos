import AsyncStorage from "@react-native-async-storage/async-storage";

import { getNorthStarProgress } from "@/services/insights";
import {
  normalizeNorthStar,
  saveNorthStar,
  getNorthStar,
} from "@/storage/repositories/north-star";
import { recordMeasurement } from "@/storage/repositories/measurements";

const NORTH_STAR_KEY = "@gymos/north-star";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("North Star: unset until the user sets one", () => {
  it("reads as unset on a fresh install instead of a placeholder goal", async () => {
    await expect(getNorthStar()).resolves.toBeNull();
  });

  it("treats a stored record with no title as unset", () => {
    expect(normalizeNorthStar({ why: "no title" })).toBeNull();
    expect(normalizeNorthStar({ title: "   " })).toBeNull();
    expect(normalizeNorthStar(null)).toBeNull();
  });

  it("reports no goal progress while the goal is unset", async () => {
    await expect(getNorthStarProgress()).resolves.toBeNull();
  });
});

describe("North Star: the write contract the rest of the app reads", () => {
  it("persists a trackable goal with unit, direction and baseline", async () => {
    const saved = await saveNorthStar({
      title: "Waist 23 in",
      why: "Feel light",
      metric: "waist",
      targetValue: 23,
      unit: "in",
      direction: "down",
      baseline: 30,
    });

    expect(saved.title).toBe("Waist 23 in");
    expect(saved.unit).toBe("in");
    expect(saved.direction).toBe("down");
    expect(saved.baseline).toBe(30);
    // The legacy label other readers still use follows the direction.
    expect(saved.goalType).toBe("loseWeight");

    const reRead = await getNorthStar();
    expect(reRead).toEqual(saved);
  });

  it("never stores the unmapped targetUnit field", async () => {
    await saveNorthStar({
      title: "Waist 23 in",
      metric: "waist",
      targetValue: 23,
      unit: "in",
      direction: "down",
    });

    const raw = JSON.parse((await AsyncStorage.getItem(NORTH_STAR_KEY))!);
    expect(raw.unit).toBe("in");
    expect(raw).not.toHaveProperty("targetUnit");
  });

  it("drops a metric that is not a real measurement type", () => {
    const normalized = normalizeNorthStar({
      title: "Bench 60 kg",
      metric: "bench",
      targetValue: 60,
      unit: "kg",
    });

    expect(normalized?.title).toBe("Bench 60 kg");
    expect(normalized?.metric).toBeUndefined();
  });

  it("reads a record written before unit existed, using its targetUnit", () => {
    const normalized = normalizeNorthStar({
      title: "Waist 23 in",
      metric: "waist",
      targetValue: 23,
      targetUnit: "in",
      lastChangedAt: "2026-09-01T00:00:00.000Z",
    });

    expect(normalized?.unit).toBe("in");
  });

  it("refuses an untitled goal and leaves the stored goal untouched", async () => {
    await saveNorthStar({ title: "Waist 23 in", metric: "waist", targetValue: 23, unit: "in" });

    await expect(saveNorthStar({ title: "  " })).rejects.toThrow(/title/i);

    const kept = await getNorthStar();
    expect(kept?.title).toBe("Waist 23 in");
  });
});

describe("North Star: progress is measured from where the goal started", () => {
  it("counts only the distance travelled since the baseline", async () => {
    await recordMeasurement({ type: "waist", value: 30, unit: "in" });
    await saveNorthStar({
      title: "Waist 23 in",
      metric: "waist",
      targetValue: 23,
      unit: "in",
      direction: "down",
      goalType: "loseWeight",
      baseline: 30,
    });

    // A goal just set starts at 0 %, not at target/current.
    const atStart = await getNorthStarProgress();
    expect(atStart).toMatchObject({ percent: 0, direction: "descending", target: 23, unit: "in" });

    await recordMeasurement({ type: "waist", value: 27, unit: "in" });

    // 3 of 7 inches travelled.
    const partway = await getNorthStarProgress();
    expect(partway?.percent).toBe(43);
    expect(partway?.current).toBe(27);
  });

  it("reaches 100 % at the target and does not overshoot", async () => {
    await saveNorthStar({
      title: "Biceps 18 in",
      metric: "biceps",
      targetValue: 18,
      unit: "in",
      direction: "up",
      baseline: 15,
    });

    await recordMeasurement({ type: "biceps", value: 18, unit: "in", side: "right" });
    expect((await getNorthStarProgress())?.percent).toBe(100);

    await recordMeasurement({ type: "biceps", value: 19, unit: "in", side: "right" });
    expect((await getNorthStarProgress())?.percent).toBe(100);
  });
});
