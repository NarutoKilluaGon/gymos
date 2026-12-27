import AsyncStorage from "@react-native-async-storage/async-storage";
import { getEvents } from "@/storage/events";
import {
  addSupplement,
  archiveSupplement,
} from "@/storage/repositories/supplements";
import { setSupplementTaken } from "@/storage/repositories/supplement-logs";
import { updateForgeSettings } from "@/storage/repositories/forge-settings";
import { updateNourishSettings } from "@/storage/repositories/nourish-settings";
import { saveNorthStar } from "@/storage/repositories/north-star";
import { setTodaySteps, addSteps } from "@/storage/repositories/steps";
import {
  addProgressPhoto,
  deleteProgressPhoto,
} from "@/storage/repositories/progress-photos";
import { setModuleEnabled } from "@/storage/repositories/modules";

jest.mock("expo-file-system", () => {
  const fs = {
    files: new Map<string, string>([["file:///photo.jpg", "data"]]),
    dirs: new Set<string>(),
  };

  const join = (base: string | { uri: string }, name?: string) => {
    const root = typeof base === "string" ? base : base.uri;
    return name === undefined ? root : `${root}/${name}`;
  };

  class MockDirectory {
    uri: string;
    constructor(base: string | { uri: string }, name?: string) {
      this.uri = join(base, name);
    }
    get exists() {
      return fs.dirs.has(this.uri);
    }
    create() {
      fs.dirs.add(this.uri);
    }
  }

  class MockFile {
    uri: string;
    constructor(base: string | { uri: string }, name?: string) {
      this.uri = join(base, name);
    }
    get exists() {
      return fs.files.has(this.uri);
    }
    create() {
      fs.files.set(this.uri, "");
    }
    async copy(destination: { uri: string }) {
      fs.files.set(destination.uri, fs.files.get(this.uri) ?? "");
    }
    delete() {
      fs.files.delete(this.uri);
    }
  }

  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: { document: "file:///document" },
  };
});

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("Batch E: Data Instrumentation Events", () => {
  it("records supplement.created, supplement.taken, supplement.skipped, and supplement.archived", async () => {
    const added = await addSupplement("Creatine", "5g", "morning");
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const supp = added.supplement;

    const createdEvents = (await getEvents()).filter(
      (e) => e.type === "supplement.created",
    );
    expect(createdEvents.length).toBe(1);
    expect(createdEvents[0].payload).toMatchObject({
      supplementId: supp!.id,
      name: "Creatine",
      dosage: "5g",
      timing: "morning",
    });

    await setSupplementTaken("2026-10-16", supp!.id, true);
    const takenEvents = (await getEvents()).filter(
      (e) => e.type === "supplement.taken",
    );
    expect(takenEvents.length).toBe(1);
    expect(takenEvents[0].payload).toMatchObject({
      supplementId: supp!.id,
      name: "Creatine",
      date: "2026-10-16",
    });

    await setSupplementTaken("2026-10-16", supp!.id, false);
    const skippedEvents = (await getEvents()).filter(
      (e) => e.type === "supplement.skipped",
    );
    expect(skippedEvents.length).toBe(1);
    expect(skippedEvents[0].payload).toMatchObject({
      supplementId: supp!.id,
      name: "Creatine",
      date: "2026-10-16",
    });

    await archiveSupplement(supp!.id);
    const archivedEvents = (await getEvents()).filter(
      (e) => e.type === "supplement.archived",
    );
    expect(archivedEvents.length).toBe(1);
    expect(archivedEvents[0].payload).toMatchObject({
      supplementId: supp!.id,
      name: "Creatine",
    });
  });

  it("records plan.created, plan.activated, plan.day.edited, deload.toggled, and plan.archived", async () => {
    // 1. Create a plan
    await updateForgeSettings((curr) => ({
      ...curr,
      plans: [
        {
          id: "plan-1",
          name: "Push Pull Legs",
          schedule: {},
          rotate: false,
          deload: false,
          updatedAt: new Date().toISOString(),
          days: [
            {
              id: "day-1",
              name: "Push A",
              exercises: [
                {
                  exerciseId: "bench",
                  name: "Bench Press",
                  sets: 3,
                  reps: "8-10",
                  weight: 60,
                },
              ],
            },
            {
              id: "day-2",
              name: "Pull A",
              exercises: [
                {
                  exerciseId: "pullup",
                  name: "Pull Up",
                  sets: 3,
                  reps: "8-10",
                  weight: 0,
                },
              ],
            },
          ],
        },
      ],
      activePlanId: "plan-1",
    }));

    const events = await getEvents();
    const created = events.filter((e) => e.type === "plan.created");
    expect(created.length).toBe(1);
    expect(created[0].payload).toMatchObject({
      planId: "plan-1",
      name: "Push Pull Legs",
      dayCount: 2,
    });

    const activated = events.filter((e) => e.type === "plan.activated");
    expect(activated.length).toBe(1);
    expect(activated[0].payload).toMatchObject({
      planId: "plan-1",
      name: "Push Pull Legs",
    });

    // 2. Edit a day and toggle deload
    await updateForgeSettings((curr) => ({
      ...curr,
      plans: curr.plans.map((p) =>
        p.id === "plan-1"
          ? {
              ...p,
              deload: true,
              days: [
                {
                  id: "day-1",
                  name: "Push Heavy",
                  exercises: [
                    {
                      exerciseId: "bench",
                      name: "Bench Press",
                      sets: 4,
                      reps: "5",
                      weight: 80,
                    },
                  ],
                },
                p.days[1],
              ],
            }
          : p,
      ),
    }));

    const eventsAfterEdit = await getEvents();
    const deloadToggled = eventsAfterEdit.filter(
      (e) => e.type === "deload.toggled",
    );
    expect(deloadToggled.length).toBe(1);
    expect(deloadToggled[0].payload).toMatchObject({ active: true });

    const dayEdited = eventsAfterEdit.filter((e) => e.type === "plan.day.edited");
    expect(dayEdited.length).toBe(1);
    expect(dayEdited[0].payload).toMatchObject({
      planId: "plan-1",
      dayId: "day-1",
      name: "Push Heavy",
    });

    // 3. Archive/remove plan
    await updateForgeSettings((curr) => ({
      ...curr,
      plans: [],
      activePlanId: "",
    }));

    const eventsAfterArchive = await getEvents();
    const archived = eventsAfterArchive.filter((e) => e.type === "plan.archived");
    expect(archived.length).toBe(1);
    expect(archived[0].payload).toMatchObject({
      planId: "plan-1",
      name: "Push Pull Legs",
    });
  });

  it("records target.changed on nourish target edits and north star targetValue changes", async () => {
    await updateNourishSettings((curr) => ({
      ...curr,
      kcal: 2500,
      protein: 180,
    }));

    const events = await getEvents();
    const targetChanges = events.filter((e) => e.type === "target.changed");
    expect(targetChanges.some((e) => (e.payload as any).key === "kcal")).toBe(true);
    expect(targetChanges.some((e) => (e.payload as any).key === "protein")).toBe(true);

    await saveNorthStar({
      title: "Waist Goal",
      targetValue: 28,
      unit: "in",
    });

    await saveNorthStar({
      title: "Waist Goal",
      targetValue: 26,
      unit: "in",
    });

    const eventsAfterNorthStar = await getEvents();
    const nsChanges = eventsAfterNorthStar.filter(
      (e) =>
        e.type === "target.changed" &&
        (e.payload as any).module === "body" &&
        (e.payload as any).key === "northstar",
    );
    expect(nsChanges.length).toBe(2);
    expect(nsChanges[1].payload).toMatchObject({
      module: "body",
      key: "northstar",
      from: 28,
      to: 26,
    });
  });

  it("records steps.recorded on manual and pedometer updates", async () => {
    await setTodaySteps(5000);
    await addSteps(3000, "manual");

    const events = await getEvents();
    const stepEvents = events.filter((e) => e.type === "steps.recorded");
    expect(stepEvents.length).toBe(2);
    expect(stepEvents[0].payload).toMatchObject({
      count: 5000,
      source: "pedometer",
    });
    expect(stepEvents[1].payload).toMatchObject({
      count: 8000,
      source: "manual",
    });
  });

  it("records photo.added and photo.deleted", async () => {
    const photo = await addProgressPhoto({
      uri: "file:///photo.jpg",
      date: "2026-10-16",
      note: "Front pose",
      kind: "front",
      pose: "front-relaxed",
    });

    const events = await getEvents();
    const photoAdded = events.filter((e) => e.type === "photo.added");
    expect(photoAdded.length).toBe(1);
    expect(photoAdded[0].payload).toMatchObject({
      photoId: photo.id,
      date: "2026-10-16",
      kind: "front",
    });

    await deleteProgressPhoto(photo.id);
    const eventsAfterDelete = await getEvents();
    const photoDeleted = eventsAfterDelete.filter((e) => e.type === "photo.deleted");
    expect(photoDeleted.length).toBe(1);
    expect(photoDeleted[0].payload).toMatchObject({
      photoId: photo.id,
    });
  });

  it("records module.toggled", async () => {
    await setModuleEnabled("workouts", false);

    const events = await getEvents();
    const moduleToggled = events.filter((e) => e.type === "module.toggled");
    expect(moduleToggled.length).toBe(1);
    expect(moduleToggled[0].payload).toMatchObject({
      moduleId: "workouts",
      enabled: false,
    });
  });
});
