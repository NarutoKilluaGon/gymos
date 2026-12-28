import {
  evaluateExperimentVerdict,
  minimumDaysForWatch,
  PROTEIN_MIN_G_PER_KG,
  validateExperimentValue,
} from "@/services/experiments/verdict";

describe("experiment verdict rules & safety floors", () => {
  it("enforces D8 minimum window sizes by watched measure", () => {
    expect(minimumDaysForWatch(["sessionVolume"]).days).toBe(21);
    expect(minimumDaysForWatch(["waist"]).days).toBe(28);
    expect(minimumDaysForWatch(["mood"]).days).toBe(14);
    expect(minimumDaysForWatch(["sleepDuration", "waist"]).days).toBe(28);
  });

  it("blocks calories (D5) and enforces protein floor (D6)", () => {
    expect(validateExperimentValue({ targetKey: "calories", value: 1800 }).ok).toBe(false);
    expect(PROTEIN_MIN_G_PER_KG).toBe(0.8);
    expect(validateExperimentValue({ targetKey: "protein", value: 50, bodyWeightKg: 70 }).ok).toBe(false);
    expect(validateExperimentValue({ targetKey: "protein", value: 100, bodyWeightKg: 70 }).ok).toBe(true);
  });

  it("returns too-early when n < 5 on either side or shorter than D8 minimum", () => {
    expect(
      evaluateExperimentVerdict({
        watch: ["sessionVolume"],
        plannedDays: 21,
        samples: [{ measure: "sessionVolume", beforeAvg: 1000, beforeN: 4, duringAvg: 1200, duringN: 6 }],
      }).verdict,
    ).toBe("too-early");

    expect(
      evaluateExperimentVerdict({
        watch: ["sessionVolume"],
        plannedDays: 14,
        samples: [{ measure: "sessionVolume", beforeAvg: 1000, beforeN: 6, duringAvg: 1200, duringN: 6 }],
      }).verdict,
    ).toBe("too-early");
  });

  it("hits exact 9.9% vs 10% vs 20% verdict boundaries (100g vs 120g protein scenario)", () => {
    const noChange = evaluateExperimentVerdict({
      watch: ["sessionVolume"],
      plannedDays: 21,
      samples: [{ measure: "sessionVolume", beforeAvg: 1000, beforeN: 5, duringAvg: 1099, duringN: 5 }],
    });
    expect(noChange.verdict).toBe("no-clear-change");
    expect(noChange.summary).toContain("A comparison, not a cause.");

    const littleBetter = evaluateExperimentVerdict({
      watch: ["sessionVolume"],
      plannedDays: 21,
      samples: [{ measure: "sessionVolume", beforeAvg: 1000, beforeN: 5, duringAvg: 1100, duringN: 5 }],
    });
    expect(littleBetter.verdict).toBe("supported-little");
    expect(littleBetter.label).toBe("Supported, a little");

    const muchBetter = evaluateExperimentVerdict({
      watch: ["sessionVolume"],
      plannedDays: 21,
      samples: [{ measure: "sessionVolume", beforeAvg: 1000, beforeN: 5, duringAvg: 1250, duringN: 5 }],
    });
    expect(muchBetter.verdict).toBe("supported");

    const worse = evaluateExperimentVerdict({
      watch: ["sessionVolume"],
      plannedDays: 21,
      samples: [{ measure: "sessionVolume", beforeAvg: 1000, beforeN: 5, duringAvg: 880, duringN: 5 }],
    });
    expect(worse.verdict).toBe("not-supported");
    expect(worse.label).toBe("Not supported");
    expect(worse.summary.toLowerCase()).not.toContain("fail");
  });

  it("evaluates waist direction relative to north star direction", () => {
    const downGood = evaluateExperimentVerdict({
      watch: ["waist"],
      plannedDays: 28,
      northStarDirection: "down",
      samples: [{ measure: "waist", beforeAvg: 32, beforeN: 5, duringAvg: 28.5, duringN: 5 }],
    });
    expect(downGood.verdict).toBe("supported-little");
  });

  it("uses ONLY watched measures in the verdict", () => {
    const res = evaluateExperimentVerdict({
      watch: ["mood"],
      plannedDays: 14,
      samples: [
        { measure: "mood", beforeAvg: 3, beforeN: 6, duringAvg: 3, duringN: 6 },
        { measure: "sessionVolume", beforeAvg: 1000, beforeN: 6, duringAvg: 2000, duringN: 6 },
      ],
    });
    expect(res.verdict).toBe("no-clear-change");
    expect(res.primaryMeasure).toBe("mood");
  });
});
