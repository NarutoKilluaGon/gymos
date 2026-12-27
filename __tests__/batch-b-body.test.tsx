import AsyncStorage from "@react-native-async-storage/async-storage";
import { addMeasurement, getMeasurements } from "@/storage/repositories/measurements";
import {
  addProgressPhoto,
  getProgressPhotos,
  normalizeProgressPhoto,
} from "@/storage/repositories/progress-photos";
import {
  getLastMeasurementPart,
  setLastMeasurementPart,
  getLastMeasurementSide,
  setLastMeasurementSide,
  getLengthUnit,
  setLengthUnit,
} from "@/storage/repositories/preferences";
import { buildExport, estimatePhotosExportSize } from "@/services/export";
import type { ProgressPhoto } from "@/types/gymos";

jest.mock("expo-file-system", () => {
  const fs = {
    files: new Map<string, string>([
      ["file:///mock/photo.jpg", "image-content"],
      ["file:///mock/front.jpg", "image-content-front"],
      ["file:///mock/workout.jpg", "image-content-workout"],
    ]),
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
    get size() {
      return (fs.files.get(this.uri) ?? "").length || 1024;
    }
    create() {
      fs.files.set(this.uri, "");
    }
    write(content: string) {
      fs.files.set(this.uri, content);
    }
    async text() {
      return fs.files.get(this.uri) ?? "";
    }
    async base64() {
      return "bW9jaw==";
    }
    async copy(dest: MockFile) {
      const content = fs.files.get(this.uri) ?? "copied";
      fs.files.set(dest.uri, content);
    }
    delete() {
      fs.files.delete(this.uri);
    }
  }

  return {
    Paths: {
      document: "file:///document",
      cache: "file:///cache",
    },
    Directory: MockDirectory,
    File: MockFile,
  };
});

describe("Batch B: Body (measurements, photos, export)", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  describe("1. Measurement saves independently", () => {
    it("saves a measurement without requiring a photo, weight, or workout", async () => {
      await addMeasurement({
        type: "biceps",
        value: 14.5,
        unit: "in",
        side: "right",
        date: "2026-10-16",
      });

      const list = await getMeasurements();
      expect(list.length).toBe(1);
      expect(list[0].type).toBe("biceps");
      expect(list[0].value).toBe(14.5);
      expect(list[0].unit).toBe("in");
      expect(list[0].side).toBe("right");
      expect(list[0].timestamp).toBeDefined();
      // Verify no workout or photo required
      expect((list[0] as any).photoUri).toBeUndefined();
      expect((list[0] as any).weight).toBeUndefined();
    });

    it("saves waist measurement without sides", async () => {
      await addMeasurement({
        type: "waist",
        value: 32,
        unit: "in",
        date: "2026-10-16",
      });

      const list = await getMeasurements();
      expect(list.length).toBe(1);
      expect(list[0].type).toBe("waist");
      expect(list[0].side).toBeUndefined();
    });
  });

  describe("2. Measurement side and part preferences persist", () => {
    it("remembers and persists last used measurement side", async () => {
      const initial = await getLastMeasurementSide();
      expect(initial).toBe("right"); // default

      await setLastMeasurementSide("left");
      const updated = await getLastMeasurementSide();
      expect(updated).toBe("left");
    });

    it("remembers and persists last used measurement part", async () => {
      const initial = await getLastMeasurementPart();
      expect(initial).toBe("biceps"); // default

      await setLastMeasurementPart("waist");
      const updated = await getLastMeasurementPart();
      expect(updated).toBe("waist");
    });

    it("remembers length unit", async () => {
      const initial = await getLengthUnit();
      expect(initial).toBe("in");

      await setLengthUnit("cm");
      const updated = await getLengthUnit();
      expect(updated).toBe("cm");
    });
  });

  describe("3. Workout selfie linkage & progress comparison exclusion", () => {
    it("saves workout photo linked by sessionId", async () => {
      const photo = await addProgressPhoto({
        uri: "file:///mock/photo.jpg",
        kind: "workout",
        sessionId: "session-1234",
        date: "2026-10-16",
      });

      expect(photo.kind).toBe("workout");
      expect(photo.sessionId).toBe("session-1234");

      const all = await getProgressPhotos();
      const matched = all.find((p) => p.sessionId === "session-1234");
      expect(matched).toBeDefined();
      expect(matched?.id).toBe(photo.id);
      expect(matched?.kind).toBe("workout");
    });

    it("workout photos are distinguished from progress comparison photos", async () => {
      await addProgressPhoto({
        uri: "file:///mock/front.jpg",
        kind: "front",
        pose: "front",
        date: "2026-10-10",
      });
      await addProgressPhoto({
        uri: "file:///mock/workout.jpg",
        kind: "workout",
        sessionId: "session-5678",
        date: "2026-10-12",
      });

      const all = await getProgressPhotos();
      const progressComparisonPhotos = all.filter((p) => p.kind !== "workout");

      expect(progressComparisonPhotos.length).toBe(1);
      expect(progressComparisonPhotos[0].kind).toBe("front");
    });
  });

  describe("4. Old photos normalise additively", () => {
    it("normalises legacy photo object without kind or pose", () => {
      const legacyRaw = {
        id: "legacy-1",
        uri: "file:///photos/legacy.jpg",
        createdAt: "2026-01-01T00:00:00.000Z",
      };

      const normalized = normalizeProgressPhoto(legacyRaw as any);
      expect(normalized).not.toBeNull();
      expect(normalized?.id).toBe("legacy-1");
      expect(normalized?.uri).toBe("file:///photos/legacy.jpg");
      expect(normalized?.kind).toBeUndefined();
      expect(normalized?.pose).toBeUndefined();
      expect(normalized?.date).toBe("2026-01-01");
    });

    it("normalises workout photo correctly", () => {
      const workoutRaw: Partial<ProgressPhoto> = {
        id: "w-1",
        uri: "file:///photos/selfie.jpg",
        kind: "workout",
        sessionId: "session-999",
        date: "2026-10-15",
      };

      const normalized = normalizeProgressPhoto(workoutRaw as any);
      expect(normalized?.kind).toBe("workout");
      expect(normalized?.sessionId).toBe("session-999");
    });
  });

  describe("5. Export photo inclusion toggle and size estimate", () => {
    it("excludes photos from export bundle by default and includes when requested", async () => {
      await addProgressPhoto({
        uri: "file:///mock/front.jpg",
        kind: "front",
        date: "2026-10-10",
      });

      const bundleDefault = await buildExport();
      expect(bundleDefault.files).toBeUndefined();

      const bundleExplicitFalse = await buildExport({ includePhotos: false });
      expect(bundleExplicitFalse.files).toBeUndefined();

      const bundleIncluded = await buildExport({ includePhotos: true });
      expect(bundleIncluded.files).toBeDefined();
      expect(Object.keys(bundleIncluded.files ?? {}).length).toBeGreaterThan(0);
    });

    it("estimates photo export size safely", async () => {
      const est = await estimatePhotosExportSize();
      expect(est).toBeDefined();
      expect(typeof est.count).toBe("number");
      expect(typeof est.bytes).toBe("number");
      expect(typeof est.formatted).toBe("string");
    });
  });
});
