import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  DATA_SCHEMA_VERSION,
  getEffectiveTargetForDate,
  getFoodProvenance,
  normalizeMealRecord,
  normalizeWorkoutExercise,
  normalizeWorkoutSession,
} from "@/services/data-contract";
import { buildExport, exportToFile } from "@/services/export";
import { normalizeForgeSettings } from "@/services/forge/settings";
import { importFromUri } from "@/services/import";
import { normalizeSettings, withChange } from "@/services/nourish/targets";
import {
  getSavedFoods,
  saveMealWithItems,
} from "@/storage/repositories/saved-foods";
import type { Meal, WorkoutSession } from "@/types/gymos";

const mockFs = {
  files: new Map<string, string>(),
  dirs: new Set<string>(),
};

jest.mock("expo-file-system", () => {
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
      return mockFs.dirs.has(this.uri);
    }
    create() {
      mockFs.dirs.add(this.uri);
    }
  }

  class MockFile {
    uri: string;
    constructor(base: string | { uri: string }, name?: string) {
      this.uri = join(base, name);
    }
    get exists() {
      return mockFs.files.has(this.uri);
    }
    create(options?: { overwrite?: boolean }) {
      if (mockFs.files.has(this.uri) && !options?.overwrite) {
        throw new Error("file exists");
      }
      mockFs.files.set(this.uri, "");
    }
    write(content: string) {
      mockFs.files.set(this.uri, content);
    }
    text(): Promise<string> {
      const content = mockFs.files.get(this.uri);
      if (content === undefined) throw new Error("not found");
      return Promise.resolve(content);
    }
    base64(): Promise<string> {
      return Promise.resolve("mockBase64Data");
    }
  }

  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: { document: "file:///documents", cache: "file:///cache" },
  };
});

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

describe("Step 00: Data contract & migration safety", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockFs.files.clear();
    mockFs.dirs.clear();
    jest.restoreAllMocks();
  });

  it("normalizes legacy workout sessions idempotently without guessing ambiguous records", () => {
    const legacy: WorkoutSession = {
      id: "s-legacy",
      name: "Legacy Session",
      startedAt: "2026-10-01T08:00:00Z",
      exercises: [
        {
          id: "e-timed",
          exerciseId: "plank",
          name: "Plank",
          loadType: "timed",
          sets: [{ id: "st1", reps: 60, completed: true }],
        },
        {
          id: "e-ambig",
          exerciseId: "mystery",
          name: "Mystery Exercise",
          sets: [{ id: "st2", reps: 10, weight: 20, completed: true }],
        },
      ],
    };

    const once = normalizeWorkoutSession(legacy);
    const twice = normalizeWorkoutSession(once);

    expect(twice).toEqual(once);
    expect(once.schemaVersion).toBe(DATA_SCHEMA_VERSION);

    // Known timed exercise reads legacy reps as durationSec without losing reps
    expect(once.exercises[0].measurementKind).toBe("timed");
    expect(once.exercises[0].equipmentContext).toBe("unknown");
    expect(once.exercises[0].sets[0].reps).toBe(60);
    expect(once.exercises[0].sets[0].durationSec).toBe(60);

    // Ambiguous exercise is marked unknown, never guessed
    expect(once.exercises[1].measurementKind).toBe("unknown");
    expect(once.exercises[1].legacyMeaning).toBe("unknown");
    expect(once.exercises[1].sets[0].legacyMeaning).toBe("unknown");
    expect(once.exercises[1].sets[0].durationSec).toBeUndefined();
    expect(once.bodyweightKg).toBeUndefined();
  });

  it("separates equipment context from measurement kind", () => {
    const ex = normalizeWorkoutExercise({
      id: "ex-1",
      exerciseId: "db-bench",
      name: "Dumbbell Bench Press",
      loadType: "dumbbell",
      sets: [{ id: "s1", reps: 10, weight: 12.5, unit: "kg", completed: true }],
    });

    expect(ex.measurementKind).toBe("weighted_reps");
    expect(ex.equipmentContext).toBe("dumbbell");
    expect(ex.loadConvention).toBe("per_limb");
  });

  it("keeps legacy meal provenance as unknown and normalizes idempotently", () => {
    const legacyMeal: Meal = {
      id: "m-legacy",
      name: "Old Curry",
      timestamp: "2026-10-05T13:00:00Z",
      qty: "1 bowl",
      calories: 320,
      protein: 14,
      carbs: 30,
      fat: 16,
    };

    expect(getFoodProvenance(legacyMeal).category).toBe("unknown");
    const once = normalizeMealRecord(legacyMeal);
    const twice = normalizeMealRecord(once);
    expect(twice).toEqual(once);
    expect(once.provenance?.category).toBe("unknown");
    expect(once.provenance?.portionQuality).toBe("unknown");
    expect(once.iron).toBeUndefined();
  });

  it("keeps target history separate so older days keep their effective targets", () => {
    const initial = normalizeSettings({
      kcal: 2400,
      protein: 150,
      split: "45,25",
      cardioReturn: 0.5,
      weeklyRate: 0,
      fallbackWeightKg: 70,
      prefs: "",
      changeLog: [],
    });

    const day1 = withChange(initial, { kcal: 2400 }, "Start", new Date("2026-10-01T08:00:00Z"));
    const day10 = withChange(day1, { kcal: 2100 }, "Cut", new Date("2026-10-10T08:00:00Z"));

    expect(getEffectiveTargetForDate(day10, "2026-10-05").kcal).toBe(2400);
    expect(getEffectiveTargetForDate(day10, "2026-10-10").kcal).toBe(2100);
    expect(getEffectiveTargetForDate(day10, "2026-10-20").kcal).toBe(2100);
  });

  it("preserves additive v2 fields through Forge/Nourish normalizers and export/import round trip", async () => {
    const forgeSettings = normalizeForgeSettings({
      plans: [
        {
          id: "p1",
          name: "Upper",
          days: [
            {
              id: "d1",
              name: "Day 1",
              exercises: [
                {
                  exerciseId: "db-press",
                  name: "DB Press",
                  sets: 3,
                  reps: "8-10",
                  weight: 10,
                  measurementKind: "weighted_reps",
                  equipmentContext: "dumbbell",
                  loadConvention: "per_limb",
                  progression: { increment: 2.5, unit: "kg" },
                },
              ],
            },
          ],
          schedule: {},
          rotate: false,
          deload: false,
          updatedAt: "2026-10-01T00:00:00Z",
        },
      ],
      activePlanId: "p1",
      restSeconds: 90,
      barKg: 20,
      routinesImported: true,
      schemaVersion: 2,
      suggestionsEnabled: false,
      equipmentIncrements: { dumbbell: { increment: 2.5, unit: "kg" } },
    });

    const nourishSettings = normalizeSettings({
      kcal: 2200,
      protein: 150,
      split: "40,30",
      cardioReturn: 0.5,
      weeklyRate: -0.25,
      fallbackWeightKg: 72,
      prefs: "",
      changeLog: [],
      schemaVersion: 2,
      targetHistory: [
        {
          effectiveDate: "2026-10-01",
          kcal: 2400,
          protein: 150,
          split: "40,30",
          cardioReturn: 0.5,
          weeklyRate: 0,
          recordedAt: "2026-10-01T00:00:00Z",
        },
      ],
    });

    const mealWithProvenance: Meal = {
      id: "m-v2",
      name: "My curry",
      date: "2026-10-15",
      timezoneOffsetMin: -330,
      timestamp: "2026-10-15T13:00:00Z",
      qty: "180 g",
      calories: 250,
      protein: 12,
      carbs: 28,
      fat: 10,
      provenance: {
        category: "recipe_calculation",
        sourceId: "rec-1",
        sourceVersion: "1",
        portionQuality: "weighed",
      },
      basis: { kind: "per_serving", servingMassG: 180, label: "180 g cooked", state: "cooked" },
      portion: { amount: 180, unit: "g", massG: 180, quality: "weighed" },
      recipeId: "rec-1",
      recipeVersion: 1,
      schemaVersion: 2,
    };

    await AsyncStorage.multiSet([
      ["@gymos/forge-settings", JSON.stringify(forgeSettings)],
      ["@gymos/nourish-settings", JSON.stringify(nourishSettings)],
      ["@gymos/meals", JSON.stringify([mealWithProvenance])],
    ]);

    const bundle = await buildExport();
    expect(bundle.data["@gymos/forge-settings"]).toEqual(forgeSettings);

    const exportUri = await exportToFile();
    await AsyncStorage.clear();
    await importFromUri(exportUri);

    expect(JSON.parse((await AsyncStorage.getItem("@gymos/forge-settings"))!)).toEqual(forgeSettings);
    expect(JSON.parse((await AsyncStorage.getItem("@gymos/nourish-settings"))!)).toEqual(nourishSettings);
    expect(JSON.parse((await AsyncStorage.getItem("@gymos/meals"))!)).toEqual([mealWithProvenance]);
  });

  it("rolls back saved-foods when storage write fails without losing prior data", async () => {
    const existingMeal: Meal = {
      id: "m1",
      name: "Eggs",
      timestamp: "2026-10-15T08:00:00Z",
      qty: "2 eggs",
      calories: 140,
      protein: 12,
      carbs: 1,
      fat: 10,
    };

    // Seed an existing saved entry first
    await saveMealWithItems("Breakfast", [existingMeal], "Breakfast");
    const before = await getSavedFoods();
    expect(before.length).toBeGreaterThan(0);

    jest
      .spyOn(AsyncStorage, "setItem")
      .mockRejectedValueOnce(new Error("Disk full"));

    await expect(
      saveMealWithItems(
        "Lunch",
        [{ ...existingMeal, id: "m2", name: "Dal" }],
        "Lunch",
      ),
    ).rejects.toThrow();

    const after = await getSavedFoods();
    expect(after).toEqual(before);
  });
});
