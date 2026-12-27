import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  deleteSleepSession,
  getAllSleep,
  logSleepSession,
  restoreSleepSession,
  sleepWindowFor,
  startSleep,
  updateSleepSession,
} from "@/storage/repositories/sleep";
import { getDailyActivity } from "@/storage/daily";
import { getEvents } from "@/storage/events";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("sleepWindowFor", () => {
  it("crosses midnight for a normal night", () => {
    const { startedAt, endedAt } = sleepWindowFor({
      dateKey: "2026-10-15",
      bedtime: "23:15",
      wakeTime: "06:45",
    });

    expect(new Date(startedAt).getDate()).toBe(15);
    expect(new Date(endedAt).getDate()).toBe(16);
    expect(new Date(endedAt).getTime() - new Date(startedAt).getTime()).toBe(
      7.5 * 3_600_000,
    );
  });

  it("keeps an after-midnight bedtime on the chosen day", () => {
    const { startedAt, endedAt } = sleepWindowFor({
      dateKey: "2026-10-15",
      bedtime: "01:00",
      wakeTime: "08:00",
    });

    expect(new Date(startedAt).getDate()).toBe(15);
    expect(new Date(endedAt).getDate()).toBe(15);
    expect(new Date(endedAt).getTime() - new Date(startedAt).getTime()).toBe(
      7 * 3_600_000,
    );
  });
});

describe("logging a night", () => {
  it("files the night under the evening it started and keeps quality", async () => {
    const session = await logSleepSession({
      dateKey: "2026-10-15",
      bedtime: "23:15",
      wakeTime: "06:45",
      quality: 4,
      rested: true,
    });

    const night = await getDailyActivity("2026-10-15");

    expect(night.sleep.map((s) => s.id)).toEqual([session.id]);
    expect(session.quality).toBe(4);
    expect(session.rested).toBe(true);

    const morning = await getDailyActivity("2026-10-16");
    expect(morning.sleep).toEqual([]);

    const events = await getEvents();
    const ended = events.find((event) => event.type === "sleep.ended");

    expect(ended).toBeDefined();
    expect((ended!.payload as { sleepId: string }).sleepId).toBe(session.id);
  });

  it("rejects equal clock times, which would resolve to 24 hours", async () => {
    await expect(
      logSleepSession({
        dateKey: "2026-10-15",
        bedtime: "23:00",
        wakeTime: "23:00",
      }),
    ).rejects.toThrow("A sleep session must be shorter than 24 hours");
  });
});

describe("editing a night", () => {
  it("moves the session when its date changes, without duplicating it", async () => {
    const session = await logSleepSession({
      dateKey: "2026-10-15",
      bedtime: "23:00",
      wakeTime: "07:00",
    });

    const updated = await updateSleepSession(session.id, {
      dateKey: "2026-10-10",
      bedtime: "22:30",
      wakeTime: "06:00",
      quality: 2,
    });

    expect(updated?.id).toBe(session.id);

    const oldNight = await getDailyActivity("2026-10-15");
    const newNight = await getDailyActivity("2026-10-10");

    expect(oldNight.sleep).toEqual([]);
    expect(newNight.sleep.map((s) => s.id)).toEqual([session.id]);
    expect(newNight.sleep[0].quality).toBe(2);

    const all = await getAllSleep();
    expect(all).toHaveLength(1);
  });

  it("does not edit a session that is still open", async () => {
    const session = await logSleepSession({
      dateKey: "2026-10-15",
      bedtime: "23:00",
      wakeTime: "07:00",
    });

    // A live "going to sleep" session has no end, so it cannot be edited.
    const open = await startSleep();

    const result = await updateSleepSession(open.id, {
      dateKey: "2026-10-15",
      bedtime: "22:00",
      wakeTime: "06:00",
    });

    expect(result).toBeUndefined();
    expect(session.endedAt).toBeDefined();
  });
});

describe("delete and undo", () => {
  it("restores a deleted night into its original bucket", async () => {
    const session = await logSleepSession({
      dateKey: "2026-10-08",
      bedtime: "22:45",
      wakeTime: "06:15",
    });

    await deleteSleepSession(session.id);
    expect((await getDailyActivity("2026-10-08")).sleep).toEqual([]);

    await restoreSleepSession(session);
    expect((await getDailyActivity("2026-10-08")).sleep.map((s) => s.id)).toEqual(
      [session.id],
    );
  });
});
