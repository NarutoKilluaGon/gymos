import AsyncStorage from "@react-native-async-storage/async-storage";
import { loadCompassDataContext, invalidateCompassCache } from "@/services/compass/engine";
import { checkWeightWaistPace } from "@/services/compass/rules/weight-waist-pace";
import { measurementPoints } from "@/services/compass/series";
import { weightPoints } from "@/services/nourish/weight";
import { measurementChartSeries } from "@/services/progress-chart";
import { getDailyActivity, saveDailyActivity } from "@/storage/daily";
import { recordMeasurement, getMeasurements, getLatestMeasurement, deleteMeasurement, restoreMeasurement } from "@/storage/repositories/measurements";
import { getNourishSettings, saveNourishSettings } from "@/storage/repositories/nourish-settings";
import { updateForgeSettings } from "@/storage/repositories/forge-settings";
import { addDaysToKey, getTodayKey } from "@/utils/date";
import { getStreak } from "@/services/streak";

beforeEach(async () => {
  await AsyncStorage.clear();
  invalidateCompassCache();
});

it("Compass reads the user's saved targets and preserves a disabled rest timer", async () => {
  await saveNourishSettings({ ...await getNourishSettings(), kcal: 2375, protein: 173 });
  await updateForgeSettings((settings) => ({ ...settings, restSeconds: 0 }));
  const ctx = await loadCompassDataContext();
  expect(ctx).toMatchObject({ calorieTarget: 2375, proteinTarget: 173, restTargetSeconds: 0 });
});

it("backdating keeps the chosen day across both charts, latest reading, and delete/undo", async () => {
  const today = getTodayKey();
  const past = addDaysToKey(today, -7);
  await recordMeasurement({ type: "weight", value: 78, unit: "kg" });
  const old = await recordMeasurement({ type: "weight", value: 80, unit: "kg", date: past });
  const readings = await getMeasurements("weight");
  expect((await getLatestMeasurement("weight"))?.value).toBe(78);
  expect(weightPoints(readings).map((p) => [p.key, p.kg])).toEqual([[past, 80], [today, 78]]);
  expect(measurementPoints(readings, "weight").map((p) => p.date)).toEqual([past, today]);
  await deleteMeasurement(old.id);
  await restoreMeasurement(old);
  expect((await getDailyActivity(past)).measurements.map((m) => m.id)).toContain(old.id);
  expect((await getDailyActivity(today)).measurements).toHaveLength(1);
});

it("recovers a legacy backdated reading from its storage day without changing its creation timestamp", async () => {
  const past = addDaysToKey(getTodayKey(), -10);
  const activity = await getDailyActivity(past);
  const timestamp = new Date().toISOString();
  activity.measurements.push({ id: "legacy", type: "waist", value: 82, unit: "cm", timestamp });
  await saveDailyActivity(activity);
  const readings = await getMeasurements("waist");
  expect(readings[0]).toMatchObject({ date: past, timestamp });
  expect(measurementPoints(readings, "waist")[0].date).toBe(past);
  expect(measurementChartSeries("waist", readings)?.points[0].key).toBe(past);
});

it("unit switches do not create a weight or waist trend", async () => {
  const today = getTodayKey();
  for (let i = 0; i < 4; i++) {
    const date = addDaysToKey(today, -21 + i * 7);
    await recordMeasurement({ type: "weight", value: i % 2 ? 80 / 0.45359237 : 80, unit: i % 2 ? "lb" : "kg", date });
    await recordMeasurement({ type: "waist", value: i % 2 ? 80 / 2.54 : 80, unit: i % 2 ? "in" : "cm", date });
  }
  const ctx = await loadCompassDataContext();
  expect(checkWeightWaistPace({ ...ctx, weightUnit: "kg" })?.sentence).toContain("0.0 kg per week");
  expect(checkWeightWaistPace({ ...ctx, lengthUnit: "cm", measurements: ctx.measurements.filter((m) => m.type === "waist") })?.sentence).toContain("0.0 cm per week");
});

it("rejects impossible measurement dates before writing", async () => {
  await expect(recordMeasurement({ type: "weight", value: 80, unit: "kg", date: "2026-02-31" })).rejects.toThrow("Invalid measurement date");
  expect(await getMeasurements()).toEqual([]);
});

it("the week strip includes earlier logged days but does not mark an empty or future day", async () => {
  // Thursday: Monday and Wednesday logged, Thursday still empty.
  for (const date of ["2026-10-12", "2026-10-14", "2026-10-16"]) {
    const activity = await getDailyActivity(date);
    activity.water.push({ id: date, amountMl: 250, timestamp: `${date}T12:00:00Z` });
    await saveDailyActivity(activity);
  }
  const streak = await getStreak(new Date(2026, 9, 15, 12), true);
  expect(streak.loggedWeekDays).toEqual([0, 2]);
  expect(streak.todayActive).toBe(false);
});
