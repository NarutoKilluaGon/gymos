import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  addMeasurement,
  getMeasurements,
  recordMeasurement,
  replaceTodayWeight,
} from "@/storage/repositories/measurements";
import { addDaysToKey, getTodayKey } from "@/utils/date";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("recordMeasurement: one writer for every measurement screen", () => {
  it("replaces today's weight instead of stacking a duplicate reading", async () => {
    await recordMeasurement({ type: "weight", value: 80, unit: "kg" });
    await recordMeasurement({ type: "weight", value: 79.4, unit: "kg" });

    const weights = await getMeasurements("weight");

    expect(weights).toHaveLength(1);
    expect(weights[0].value).toBe(79.4);
  });

  it("replaces today's weight even when it arrived through the legacy append path first", async () => {
    // A reading logged before the single-writer path existed must not be
    // duplicated by the first weigh-in after the upgrade.
    await addMeasurement("weight", 80, "kg");
    await recordMeasurement({ type: "weight", value: 79, unit: "kg" });

    const weights = await getMeasurements("weight");

    expect(weights).toHaveLength(1);
    expect(weights[0].value).toBe(79);
  });

  it("keeps every waist reading, because history is not replaced", async () => {
    await recordMeasurement({ type: "waist", value: 30, unit: "in" });
    await recordMeasurement({ type: "waist", value: 22, unit: "in" });

    const waist = await getMeasurements("waist");

    expect(waist).toHaveLength(2);
    // Newest first, so the 22 in reading is the one the app shows as latest.
    expect(waist[0].value).toBe(22);
    expect(waist[1].value).toBe(30);
  });

  it("replaces weight on the day it belongs to, leaving other days alone", async () => {
    const yesterday = addDaysToKey(getTodayKey(), -1);

    await recordMeasurement({ type: "weight", value: 80, unit: "kg" });
    await recordMeasurement({ type: "weight", value: 79, unit: "kg", date: yesterday });
    await recordMeasurement({ type: "weight", value: 81, unit: "kg", date: yesterday });

    const weights = await getMeasurements("weight");

    expect(weights).toHaveLength(2);
    // Today keeps 80; yesterday holds the 81 that superseded its own 79.
    expect(weights.map((m) => m.value).sort((a, b) => a - b)).toEqual([80, 81]);
    expect(weights.filter((m) => m.value === 79)).toHaveLength(0);
  });

  it("records a waist reading on a backdated day without touching today", async () => {
    const yesterday = addDaysToKey(getTodayKey(), -1);

    await recordMeasurement({ type: "waist", value: 22, unit: "in", date: yesterday });

    const waist = await getMeasurements("waist");

    expect(waist).toHaveLength(1);
    expect(waist[0].value).toBe(22);
  });
});

describe("replaceTodayWeight stays the documented single-day primitive", () => {
  it("collapses duplicate readings already stored for today", async () => {
    await addMeasurement("weight", 80, "kg");
    await addMeasurement("weight", 81, "kg");

    const saved = await replaceTodayWeight(79, "kg");
    const weights = await getMeasurements("weight");

    expect(saved.value).toBe(79);
    expect(weights).toHaveLength(1);
    expect(weights[0].value).toBe(79);
  });
});
