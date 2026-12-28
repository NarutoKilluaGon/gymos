import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  getEffectiveTarget,
  getTargets,
  resolveEffectiveTargetValue,
  updateTargetValue,
} from "@/services/targets";
import {
  getExperiments,
  normalizeExperiment,
  startExperiment,
} from "@/storage/repositories/experiments";
import {
  getNourishSettings,
  saveNourishSettings,
} from "@/storage/repositories/nourish-settings";
import { normalizeStartSnapshot } from "@/storage/repositories/start-snapshot";
import type { Experiment } from "@/types/experiments";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("unified targets and effective-target logic", () => {
  it("returns the flat 6-item target list without module header strings", async () => {
    const targets = await getTargets("2026-12-28");
    expect(targets.map((t) => t.key)).toEqual([
      "trainingDays",
      "calories",
      "protein",
      "steps",
      "water",
      "sleep",
    ]);
    for (const t of targets) {
      expect(t.label.toLowerCase()).not.toContain("forge");
      expect(t.label.toLowerCase()).not.toContain("nourish");
      expect(t.label.toLowerCase()).not.toContain("requirement");
    }
  });

  it("borrows the protein target slot during a running experiment without mutating stored target", async () => {
    const settings = await getNourishSettings();
    await saveNourishSettings({ ...settings, protein: 120 });

    const before = await getEffectiveTarget("protein", "2026-12-28");
    expect(before.value).toBe(120);
    expect(before.source).toBe("you");

    const { experiment } = await startExperiment({
      targetKey: "protein",
      from: 120,
      to: 100,
      startedOn: "2026-12-20",
      plannedDays: 14,
      watch: ["sessionVolume"],
      hypothesis: "Testing lower protein on session volume",
    });

    const during = await getEffectiveTarget("protein", "2026-12-28");
    expect(during.value).toBe(100);
    expect(during.source).toBe("experiment");
    expect(during.pausedValue).toBe(120);
    expect(during.experimentId).toBe(experiment.id);

    // Stored target stays untouched at 120 g!
    const storedAfter = await getNourishSettings();
    expect(storedAfter.protein).toBe(120);
  });

  it("blocks a second running experiment on the same target and warns on overlapping watch measures", async () => {
    await startExperiment({
      targetKey: "protein",
      from: 120,
      to: 100,
      startedOn: "2026-12-20",
      plannedDays: 21,
      watch: ["sessionVolume"],
    });

    await expect(
      startExperiment({
        targetKey: "protein",
        from: 120,
        to: 110,
        startedOn: "2026-12-21",
        plannedDays: 21,
        watch: ["waist"],
      }),
    ).rejects.toThrow("already running");

    const second = await startExperiment({
      targetKey: "sleep",
      from: 7,
      to: 8,
      startedOn: "2026-12-21",
      plannedDays: 21,
      watch: ["sessionVolume"],
    });
    expect(second.overlapWarning).toBe("These two will be hard to tell apart");
  });

  it("calories always report auto source and ignore running experiments", () => {
    const exp: Experiment = {
      id: "e1",
      targetKey: "protein",
      from: 120,
      to: 100,
      startedOn: "2026-12-20",
      plannedDays: 14,
      status: "running",
      watch: ["sessionVolume"],
    };
    expect(resolveEffectiveTargetValue("calories", 2200, [exp], "2026-12-28")).toEqual({
      value: 2200,
      source: "auto",
    });
  });

  it("normalizes old/malformed experiment and start-snapshot fixtures safely", async () => {
    expect(normalizeExperiment(null)).toBeNull();
    expect(normalizeExperiment({ id: "bad" })).toBeNull();
    expect(normalizeExperiment({ id: "e1", targetKey: "calories", from: 1, to: 2, startedOn: "2026-12-01", plannedDays: 14, status: "running", watch: [] })).toBeNull();
    expect(normalizeStartSnapshot({})).toBeNull();
    expect(normalizeStartSnapshot({ date: "2026-12-01", weight: 70, weightUnit: "kg" })?.weight).toBe(70);
    await AsyncStorage.setItem("@gymos/experiments", JSON.stringify([{ bad: true }]));
    expect(await getExperiments()).toEqual([]);
  });

  it("updates target value cleanly", async () => {
    await updateTargetValue("water", 3.0);
    const t = await getEffectiveTarget("water", "2026-12-28");
    expect(t.value).toBe(3);
  });
});
