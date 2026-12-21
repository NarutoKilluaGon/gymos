import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  addSupplement,
  updateSupplement,
  getSupplements,
} from "@/storage/repositories/supplements";
import {
  computeSupplementAdherence,
  doseStateOf,
  getAllSupplementLogs,
  getEnabledSupplementProgress,
  getSupplementLogsForDate,
  isActiveSupplement,
  setSupplementDose,
} from "@/storage/repositories/supplement-logs";
import { addDaysToKey } from "@/utils/date";

const TODAY = "2026-10-16";

async function addCreatine(startedOn = "2026-10-01") {
  const result = await addSupplement("Creatine", {
    dosage: "5 g",
    startedOn,
  });

  if (!result.ok) throw new Error("could not add supplement");

  return result.supplement;
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("dose states", () => {
  it("reads legacy booleans without turning a missing answer into a skip", () => {
    expect(doseStateOf(true)).toBe("taken");
    expect(doseStateOf(false)).toBe("skipped");
    expect(doseStateOf(undefined)).toBe("not-yet");
    expect(doseStateOf("taken")).toBe("taken");
    expect(doseStateOf("skipped")).toBe("skipped");
  });

  it("stores taken and skipped, and clears back to not yet", async () => {
    const supp = await addCreatine();

    await setSupplementDose(TODAY, supp.id, "taken");
    expect((await getSupplementLogsForDate(TODAY))[supp.id]).toBe("taken");

    await setSupplementDose(TODAY, supp.id, "skipped");
    expect((await getSupplementLogsForDate(TODAY))[supp.id]).toBe("skipped");

    await setSupplementDose(TODAY, supp.id, "not-yet");
    expect(await getSupplementLogsForDate(TODAY)).toEqual({});
  });

  it("keeps every concurrent dose write", async () => {
    const supp = await addCreatine();

    await Promise.all([
      setSupplementDose(TODAY, supp.id, "taken"),
      setSupplementDose(addDaysToKey(TODAY, -1), supp.id, "skipped"),
      setSupplementDose(addDaysToKey(TODAY, -2), supp.id, "taken"),
    ]);

    const logs = await getAllSupplementLogs();

    expect(logs[TODAY][supp.id]).toBe("taken");
    expect(logs[addDaysToKey(TODAY, -1)][supp.id]).toBe("skipped");
    expect(logs[addDaysToKey(TODAY, -2)][supp.id]).toBe("taken");
  });
});

describe("adherence", () => {
  it("counts taken over the days since the supplement started", async () => {
    const supp = await addCreatine("2026-10-10");

    await setSupplementDose("2026-10-10", supp.id, "taken");
    await setSupplementDose("2026-10-11", supp.id, "taken");
    await setSupplementDose("2026-10-12", supp.id, "skipped");

    const adherence = computeSupplementAdherence(
      supp,
      await getAllSupplementLogs(),
      TODAY,
    );

    expect(adherence.eligibleDays).toBe(7); // 10th–16th inclusive
    expect(adherence.taken).toBe(2);
    expect(adherence.skipped).toBe(1);
    expect(adherence.notYet).toBe(4);
    expect(adherence.percent).toBe(29);
  });

  it("stops counting at stoppedOn", async () => {
    const supp = await addCreatine("2026-10-01");
    await updateSupplement({ ...supp, stoppedOn: "2026-10-05" });

    const [stopped] = await getSupplements();
    const adherence = computeSupplementAdherence(
      stopped,
      {},
      TODAY,
    );

    expect(adherence.eligibleDays).toBe(5); // 1st–5th inclusive
    expect(adherence.percent).toBe(0);
  });
});

describe("active filter", () => {
  it("excludes a supplement stopped today from today's progress", async () => {
    const supp = await addCreatine("2026-10-01");
    await setSupplementDose(TODAY, supp.id, "taken");

    expect(await getEnabledSupplementProgress(TODAY)).toEqual({
      total: 1,
      taken: 1,
    });

    await updateSupplement({ ...supp, stoppedOn: TODAY });

    const [stopped] = await getSupplements();
    expect(isActiveSupplement(stopped, TODAY)).toBe(false);
    expect(await getEnabledSupplementProgress(TODAY)).toEqual({
      total: 0,
      taken: 0,
    });
  });
});
