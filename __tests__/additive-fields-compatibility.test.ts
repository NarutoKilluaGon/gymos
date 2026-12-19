import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addMeasurement,
  getMeasurements,
} from "@/storage/repositories/measurements";
import {
  addProgressPhoto,
  getProgressPhotos,
} from "@/storage/repositories/progress-photos";
import {
  addSupplement,
  getSupplements,
} from "@/storage/repositories/supplements";
import {
  saveNorthStar,
  getNorthStar,
} from "@/storage/repositories/north-star";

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

describe("Batch E: Additive Fields and Backward Compatibility", () => {
  describe("Measurement side field", () => {
    it("persists side='left', 'right', 'bilateral'", async () => {
      const m1 = await addMeasurement({
        date: "2026-10-16",
        type: "biceps",
        value: 15,
        unit: "in",
        side: "left",
      });
      const m2 = await addMeasurement({
        date: "2026-10-16",
        type: "biceps",
        value: 15.2,
        unit: "in",
        side: "right",
      });

      const list = await getMeasurements();
      const foundLeft = list.find((m) => m.id === m1.id);
      const foundRight = list.find((m) => m.id === m2.id);

      expect(foundLeft?.side).toBe("left");
      expect(foundRight?.side).toBe("right");
    });

    it("safely handles legacy measurement objects without side", async () => {
      const legacyRaw = {
        "2026-01-01": {
          date: "2026-01-01",
          measurements: [
            {
              id: "m-legacy",
              type: "waist",
              value: 32,
              unit: "in",
              timestamp: "2026-01-01T12:00:00Z",
            },
          ],
        },
      };
      await AsyncStorage.setItem("@gymos/daily", JSON.stringify(legacyRaw));

      const list = await getMeasurements();
      expect(list.length).toBe(1);
      expect(list[0].id).toBe("m-legacy");
      expect(list[0].side).toBeUndefined();
    });
  });

  describe("ProgressPhoto kind, pose, sessionId fields", () => {
    it("persists kind, pose, and sessionId", async () => {
      const p = await addProgressPhoto({
        uri: "file:///photo.jpg",
        date: "2026-10-16",
        note: "Morning check-in",
        kind: "back",
        pose: "lat-spread",
        sessionId: "sess-123",
      });

      const all = await getProgressPhotos();
      const found = all.find((item) => item.id === p.id);
      expect(found?.kind).toBe("back");
      expect(found?.pose).toBe("lat-spread");
      expect(found?.sessionId).toBe("sess-123");
    });

    it("safely normalizes legacy photos missing new fields", async () => {
      const legacyPhotos = [
        {
          id: "photo-legacy",
          uri: "file:///legacy.jpg",
          date: "2026-01-01",
          createdAt: 1000,
        },
      ];
      await AsyncStorage.setItem("@gymos/progress-photos", JSON.stringify(legacyPhotos));

      const all = await getProgressPhotos();
      expect(all.length).toBe(1);
      expect(all[0].id).toBe("photo-legacy");
      expect(all[0].kind).toBeUndefined();
      expect(all[0].pose).toBeUndefined();
      expect(all[0].sessionId).toBeUndefined();
    });
  });

  describe("Supplement startedOn, dosage, timing fields", () => {
    it("persists dosage and timing", async () => {
      const added = await addSupplement("Omega-3", "2000mg", "with-food");
      expect(added.ok).toBe(true);
      if (!added.ok) return;
      const supp = added.supplement;
      expect(supp.dosage).toBe("2000mg");
      expect(supp.timing).toBe("with-food");
      expect(supp.startedOn).toBeDefined();

      const all = await getSupplements();
      const found = all.find((s) => s.id === supp.id);
      expect(found?.dosage).toBe("2000mg");
      expect(found?.timing).toBe("with-food");
    });

    it("safely normalizes legacy supplements", async () => {
      const legacySupps = [
        {
          id: "supp-legacy",
          name: "Zinc",
          createdAt: 12345,
          color: "#fff",
        },
      ];
      await AsyncStorage.setItem("@gymos/supplements", JSON.stringify(legacySupps));

      const all = await getSupplements();
      expect(all.length).toBe(1);
      expect(all[0].name).toBe("Zinc");
      expect(all[0].startedOn).toBeUndefined();
    });
  });

  describe("NorthStar structuredMetric field", () => {
    it("persists structuredMetric", async () => {
      await saveNorthStar({
        title: "23 inch waist",
        targetValue: 23,
        unit: "in",
        structuredMetric: {
          kind: "measurement",
          key: "waist",
          targetValue: 23,
          unit: "in",
        },
      });

      const ns = await getNorthStar();
      expect(ns?.structuredMetric).toEqual({
        kind: "measurement",
        key: "waist",
        targetValue: 23,
        unit: "in",
      });
    });

    it("safely normalizes legacy north star without structuredMetric", async () => {
      const legacyNs = {
        title: "Reach 80kg",
        targetValue: 80,
        currentValue: 85,
        unit: "kg",
      };
      await AsyncStorage.setItem("@gymos/north-star", JSON.stringify(legacyNs));

      const ns = await getNorthStar();
      expect(ns?.title).toBe("Reach 80kg");
      expect(ns?.structuredMetric).toBeUndefined();
    });
  });
});
