import AsyncStorage from "@react-native-async-storage/async-storage";

import { getEvents } from "@/storage/events";
import {
  addSupplement,
  getSupplements,
  removeSupplement,
  setSupplementEnabled,
  updateSupplement,
} from "@/storage/repositories/supplements";
import {
  getSupplementLogsForDate,
  setSupplementTaken,
} from "@/storage/repositories/supplement-logs";

// The supplement stack and its daily logs are multi-writer keys: the
// module screen, Home's log sheet and the Hub sheet all write them.
// These tests pin the two failure modes the audit found — a silent
// no-op on a duplicate add, and lost updates between overlapping
// read → modify → write cycles.

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("addSupplement result contract", () => {
  it("reports a duplicate instead of silently doing nothing", async () => {
    const first = await addSupplement("Creatine");
    expect(first).toMatchObject({ ok: true, resumed: false });

    const second = await addSupplement("creatine");
    expect(second).toEqual({ ok: false, reason: "duplicate" });

    const stack = await getSupplements();
    expect(stack).toHaveLength(1);
  });

  it("reports an empty name as a reason, not a crash", async () => {
    expect(await addSupplement("   ")).toEqual({
      ok: false,
      reason: "empty-name",
    });
    expect(await getSupplements()).toHaveLength(0);
  });

  it("resumes a stopped supplement of the same name instead of refusing it", async () => {
    const added = await addSupplement("Magnesium");
    if (!added.ok) throw new Error("expected the add to succeed");

    await updateSupplement({ ...added.supplement, stoppedOn: "2026-10-01" });

    const readded = await addSupplement("Magnesium");
    expect(readded.ok).toBe(true);
    if (!readded.ok) return;
    expect(readded.resumed).toBe(true);
    expect(readded.supplement.id).toBe(added.supplement.id);
    expect(readded.supplement.stoppedOn).toBeUndefined();

    const stack = await getSupplements();
    expect(stack).toHaveLength(1);
    expect(stack[0].stoppedOn).toBeUndefined();

    const resumed = (await getEvents()).filter(
      (e) => e.type === "supplement.resumed",
    );
    expect(resumed).toHaveLength(1);
    expect(resumed[0].payload).toMatchObject({ name: "Magnesium" });
  });
});

describe("the stack is a single serialized writer", () => {
  it("does not lose a concurrent edit", async () => {
    const ids: string[] = [];
    for (const name of ["Vitamin D", "Zinc"]) {
      const added = await addSupplement(name);
      if (!added.ok) throw new Error("expected the add to succeed");
      ids.push(added.supplement.id);
    }

    // Both writes snapshot the whole stack. Without the mutex the last
    // write wins and one name change disappears.
    await Promise.all([
      setSupplementEnabled(ids[0], false),
      setSupplementEnabled(ids[1], false),
    ]);

    const stack = await getSupplements();
    expect(stack.map((s) => s.enabled)).toEqual([false, false]);
  });

  it("keeps an add that races a removal", async () => {
    const first = await addSupplement("Omega-3");
    if (!first.ok) throw new Error("expected the add to succeed");

    await Promise.all([
      removeSupplement(first.supplement.id),
      addSupplement("Creatine"),
    ]);

    const stack = await getSupplements();
    expect(stack.map((s) => s.name)).toEqual(["Creatine"]);
  });
});

describe("supplement logs are a single serialized writer", () => {
  it("keeps every dose ticked at the same moment", async () => {
    const ids: string[] = [];
    for (const name of ["Creatine", "Whey", "Zinc"]) {
      const added = await addSupplement(name);
      if (!added.ok) throw new Error("expected the add to succeed");
      ids.push(added.supplement.id);
    }

    await Promise.all(
      ids.map((id) => setSupplementTaken("2026-10-16", id, true)),
    );

    const logs = await getSupplementLogsForDate("2026-10-16");
    expect(Object.keys(logs).sort()).toEqual([...ids].sort());
    expect(Object.values(logs)).toEqual([true, true, true]);
  });

  it("leaves other days untouched when flipping one dose", async () => {
    const added = await addSupplement("Creatine");
    if (!added.ok) throw new Error("expected the add to succeed");

    await setSupplementTaken("2026-10-15", added.supplement.id, true);
    await setSupplementTaken("2026-10-16", added.supplement.id, false);

    expect(await getSupplementLogsForDate("2026-10-15")).toEqual({
      [added.supplement.id]: true,
    });
    expect(await getSupplementLogsForDate("2026-10-16")).toEqual({
      [added.supplement.id]: false,
    });
  });
});
