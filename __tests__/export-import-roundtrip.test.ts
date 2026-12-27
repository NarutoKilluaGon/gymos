import AsyncStorage from "@react-native-async-storage/async-storage";

import { buildExport, exportToFile } from "@/services/export";
import { importFromUri } from "@/services/import";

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
    Paths: {
      document: "file:///documents",
      cache: "file:///cache",
    },
  };
});

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

describe("Export / Import Round-trip Deep Equality", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockFs.files.clear();
    mockFs.dirs.clear();
  });

  it("exports complete data fixture, wipes storage, imports, and maintains deep equality", async () => {
    const FULL_FIXTURE: Record<string, unknown> = {
      "@gymos/daily": {
        "2026-10-15": {
          date: "2026-10-15",
          water: [{ id: "w1", amountMl: 500, timestamp: "2026-10-15T09:00:00Z" }],
          workouts: [
            {
              id: "sess1",
              name: "Push Day",
              date: "2026-10-15",
              startedAt: "2026-10-15T10:00:00Z",
              endedAt: "2026-10-15T11:00:00Z",
              exercises: [
                {
                  id: "ex1",
                  name: "Bench Press",
                  sets: [{ id: "s1", reps: 8, weight: 80, completed: true }],
                },
              ],
            },
          ],
          meals: [],
          sleep: [{ id: "sl1", startedAt: "2026-10-14T23:00:00Z", endedAt: "2026-10-15T07:00:00Z" }],
          measurements: [{ id: "m1", type: "waist", value: 31, unit: "in", timestamp: "2026-10-15T08:00:00Z" }],
          journal: [{ id: "j1", text: "Felt strong today", timestamp: "2026-10-15T12:00:00Z" }],
        },
      },
      "@gymos/meals": {
        "2026-10-15": [
          {
            id: "meal1",
            name: "Eggs and toast",
            qty: "3 eggs, 2 slices",
            calories: 420,
            protein: 26,
            carbs: 32,
            fat: 18,
            timestamp: "2026-10-15T08:30:00Z",
            slot: "Breakfast",
          },
        ],
      },
      "@gymos/saved-foods": [
        {
          id: "sf1",
          name: "Oatmeal",
          calories: 150,
          protein: 5,
          carbs: 27,
          fat: 3,
          qty: "1 bowl",
          createdAt: "2026-10-01T08:00:00Z",
        },
      ],
      "@gymos/forge-settings": {
        unit: "kg",
        restTimerDurationSec: 90,
        activePlanId: "plan1",
      },
      "@gymos/routines": [
        {
          id: "plan1",
          name: "Push / Pull / Legs",
          days: [{ id: "d1", name: "Push", exercises: [] }],
        },
      ],
      "@gymos/custom-exercises": [
        { id: "ce1", name: "Landmine Press", muscleGroup: "Shoulders" },
      ],
      "@gymos/prs": {
        ex1: { exerciseId: "ex1", weight: 100, reps: 5, unit: "kg", timestamp: "2026-10-10T10:00:00Z" },
      },
      "@gymos/nourish-settings": {
        kcal: 2500,
        protein: 160,
        split: "40,30",
        cardioReturn: 0.5,
        weeklyRate: -0.25,
        fallbackWeightKg: 75,
        prefs: "High protein, no peanuts",
        changeLog: [],
      },
      "@gymos/nourish-feel": {
        "2026-10-15": { meal1: 2 },
      },
      "@gymos/nourish-cardio": {
        "2026-10-15": [
          {
            id: "cardio1",
            name: "Morning Walk",
            activity: "walk",
            detail: "30 min",
            minutes: 30,
            durationMin: 30,
            kcal: 140,
            loggedAt: "2026-10-15T07:30:00Z",
          },
        ],
      },
      "@gymos/nourish-occasion-titles": {
        Breakfast: "Post-run breakfast",
      },
      "@gymos/steps": {
        "2026-10-15": 8450,
      },
      "@gymos/supplements": [
        { id: "sup1", name: "Creatine", enabled: true, createdAt: "2026-10-01T00:00:00Z" },
      ],
      "@gymos/supplement-logs": {
        "2026-10-15": { sup1: true },
      },
      "@gymos/north-star": {
        title: "23 inch waist",
        why: "Stay lean and athletic",
        lastChangedAt: "2026-10-01T00:00:00Z",
      },
      "@gymos/events": [
        {
          id: "ev1",
          type: "water.logged",
          timestamp: "2026-10-15T09:00:00Z",
          payload: { amountMl: 500 },
        },
      ],
      "@gymos/modules": {
        workouts: true,
        nutrition: true,
        water: true,
        sleep: true,
        journal: true,
        bodyweight: true,
        measurements: true,
        supplements: true,
        progressPhotos: true,
      },
      "@gymos/reminders": {
        workoutTime: "08:00",
        enabled: true,
      },
      "@gymos/weight-unit": "kg",
    };

    // 1. Seed storage with full fixture
    const seedPairs = Object.entries(FULL_FIXTURE).map(([k, v]) => [
      k,
      JSON.stringify(v),
    ] as [string, string]);
    await AsyncStorage.multiSet(seedPairs);

    // 2. Export to bundle and cache file
    const bundle = await buildExport();
    expect(bundle.app).toBe("gymos");
    expect(bundle.format).toBe(1);

    const exportUri = await exportToFile();
    expect(exportUri).toContain("gymos-export-");

    // 3. Wipe storage completely
    await AsyncStorage.clear();
    const keysAfterClear = await AsyncStorage.getAllKeys();
    expect(keysAfterClear.length).toBe(0);

    // 4. Import from the backup file
    const importedCount = await importFromUri(exportUri);
    expect(importedCount).toBeGreaterThanOrEqual(Object.keys(FULL_FIXTURE).length);

    // 5. Assert deep equality for every repository key in fixture
    for (const [key, expectedValue] of Object.entries(FULL_FIXTURE)) {
      const restoredRaw = await AsyncStorage.getItem(key);
      expect(restoredRaw).not.toBeNull();
      const restoredValue = (() => {
        try {
          return JSON.parse(restoredRaw!);
        } catch {
          return restoredRaw;
        }
      })();
      expect(restoredValue).toEqual(expectedValue);
    }
  });
});
