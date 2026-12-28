import AsyncStorage from "@react-native-async-storage/async-storage";

import { buildExport } from "@/services/export";
import { EXPERIMENTS_STORAGE_KEY, START_SNAPSHOT_STORAGE_KEY } from "@/storage/constants";
import { getEvents } from "@/storage/events";
import { startExperiment, getExperiments } from "@/storage/repositories/experiments";
import { getAllMoodCheckIns, saveMoodCheckIn } from "@/storage/repositories/mood";
import { getStartSnapshot, saveStartSnapshot } from "@/storage/repositories/start-snapshot";
import { evaluateExperimentVerdict } from "@/services/experiments/verdict";

/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs") as { readFileSync: (p: string, enc: string) => string };
const path = require("path") as { resolve: (...p: string[]) => string };
declare const __dirname: string;

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("v2 export/import round-trip, mood events, hub cleanup & copy rules", () => {
  it("exports @gymos/experiments, @gymos/start-snapshot, and @gymos/mood-checkins losslessly", async () => {
    await startExperiment({
      targetKey: "protein",
      from: 120,
      to: 100,
      startedOn: "2026-12-20",
      plannedDays: 14,
      watch: ["mood"],
      hypothesis: "Testing lower protein",
    });
    await saveStartSnapshot({
      capturedAt: "2026-12-01T10:00:00Z",
      date: "2026-12-01",
      weight: 72,
      weightUnit: "kg",
      waist: 32,
      waistUnit: "in",
    });
    await saveMoodCheckIn({
      date: "2026-12-28",
      mood: "good",
      energy: "steady",
      tags: ["Focused"],
      note: "Calm session",
    });

    const bundle = await buildExport();
    expect(bundle.data[EXPERIMENTS_STORAGE_KEY]).toBeDefined();
    expect(bundle.data[START_SNAPSHOT_STORAGE_KEY]).toBeDefined();
    expect(bundle.data["@gymos/mood-checkins"]).toBeDefined();

    // Restore into clean storage
    await AsyncStorage.clear();
    const pairs = Object.entries(bundle.data).map(([k, v]) => [k, JSON.stringify(v)] as [string, string]);
    await AsyncStorage.multiSet(pairs);

    expect((await getExperiments())).toHaveLength(1);
    expect((await getStartSnapshot())?.weight).toBe(72);
    expect((await getAllMoodCheckIns())[0]?.mood).toBe("good");
  });

  it("emits mood.logged and allows editing same-day check-in without duplicates", async () => {
    await saveMoodCheckIn({ date: "2026-12-28", mood: "okay" });
    await saveMoodCheckIn({ date: "2026-12-28", mood: "great", energy: "charged" });
    const all = await getAllMoodCheckIns();
    expect(all).toHaveLength(1);
    expect(all[0]?.mood).toBe("great");
    const events = await getEvents();
    expect(events.some((e) => e.type === "mood.logged")).toBe(true);
  });

  it("removes duplicated Journal, Workout history, and Personal records rows from Hub", () => {
    const hub = fs.readFileSync(path.resolve(__dirname, "../src/app/hub.tsx"), "utf8");
    expect(hub).not.toContain('title="Journal"');
    expect(hub).not.toContain('title="Workout history"');
    expect(hub).not.toContain('title="Personal records"');
    expect(hub).toContain('title="Lock photos and journal"');
  });

  it("enforces calm copy rules on verdict templates (no banned or shaming words)", () => {
    const banned = /\b(because|caused|due to|proves|guarantee|streak|score|level|xp|rank|behind|failed|lazy|missed|should|must)\b/i;
    const cases = [
      evaluateExperimentVerdict({
        watch: ["sessionVolume"],
        plannedDays: 21,
        samples: [{ measure: "sessionVolume", beforeAvg: 1000, beforeN: 5, duringAvg: 1250, duringN: 5 }],
      }),
      evaluateExperimentVerdict({
        watch: ["sessionVolume"],
        plannedDays: 21,
        samples: [{ measure: "sessionVolume", beforeAvg: 1000, beforeN: 5, duringAvg: 800, duringN: 5 }],
      }),
      evaluateExperimentVerdict({
        watch: ["mood"],
        plannedDays: 14,
        samples: [{ measure: "mood", beforeAvg: 3, beforeN: 3, duringAvg: 3, duringN: 4 }],
      }),
    ];
    for (const c of cases) {
      expect(c.summary).not.toMatch(banned);
      expect(c.summary).not.toContain("!");
      expect(c.summary.length).toBeLessThanOrEqual(120);
      expect(c.summary).toContain("A comparison, not a cause.");
    }
  });
});
