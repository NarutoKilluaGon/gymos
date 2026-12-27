import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  addSteps,
  getAllSteps,
  getStepsForDate,
  setStepsForDate,
} from "@/storage/repositories/steps";
import { addDaysToKey, getTodayKey } from "@/utils/date";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("step writes", () => {
  it("does not lose deltas written concurrently", async () => {
    await Promise.all([addSteps(120), addSteps(80), addSteps(50)]);

    expect(await getStepsForDate(getTodayKey())).toBe(250);
  });

  it("never goes below zero", async () => {
    await addSteps(10);
    await addSteps(-50);

    expect(await getStepsForDate(getTodayKey())).toBe(0);
  });

  it("lets a manual count replace the day's value", async () => {
    await addSteps(1000);
    await setStepsForDate(getTodayKey(), 4200, "manual");

    expect(await getStepsForDate(getTodayKey())).toBe(4200);
  });

  it("writes a backdated day without touching today", async () => {
    const yesterday = addDaysToKey(getTodayKey(), -1);

    await setStepsForDate(yesterday, 7300, "manual");

    const all = await getAllSteps();
    expect(all[yesterday]).toBe(7300);
    expect(all[getTodayKey()]).toBeUndefined();
  });

  it("clamps negative manual input and floors fractions", async () => {
    await setStepsForDate(getTodayKey(), -10, "manual");
    expect(await getStepsForDate(getTodayKey())).toBe(0);

    await setStepsForDate(getTodayKey(), 1234.9, "manual");
    expect(await getStepsForDate(getTodayKey())).toBe(1234);
  });
});
