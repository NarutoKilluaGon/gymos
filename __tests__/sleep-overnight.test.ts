import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  deleteSleepSession,
  endSleep,
  getAllSleep,
  restoreSleepSession,
  startSleep,
} from "@/storage/repositories/sleep";
import { getDailyActivity } from "@/storage/daily";
import { addDaysToKey } from "@/utils/date";

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 9, 4, 23, 30, 0));
});

afterEach(() => {
  jest.useRealTimers();
});

describe("a night that crosses midnight", () => {
  it("starts on the night it began", async () => {
    const session = await startSleep();

    expect(session.endedAt).toBeUndefined();

    const night = await getDailyActivity("2026-10-04");
    expect(night.sleep.map((s) => s.id)).toEqual([session.id]);
  });

  it("closes after midnight with the full duration, filed under the night it started", async () => {
    const started = await startSleep();

    // 07:00 the next morning — endSleep used to look only in today's bucket,
    // so the session could never be closed.
    jest.setSystemTime(new Date(2026, 9, 5, 7, 0, 0));

    const ended = await endSleep(started.id);

    expect(ended).toBeDefined();
    expect(ended?.endedAt).toBe(new Date(2026, 9, 5, 7, 0, 0).toISOString());

    const durationMs =
      new Date(ended!.endedAt!).getTime() - new Date(ended!.startedAt).getTime();
    expect(durationMs).toBe(7.5 * 3_600_000);

    const sessions = await getAllSleep();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].endedAt).toBeDefined();

    // Still stored on the night it started, not moved to today.
    const night = await getDailyActivity("2026-10-04");
    expect(night.sleep).toHaveLength(1);
    expect(night.sleep[0].endedAt).toBeDefined();

    const nextDay = await getDailyActivity("2026-10-05");
    expect(nextDay.sleep ?? []).toHaveLength(0);
  });

  it("is not closed twice", async () => {
    const started = await startSleep();

    jest.setSystemTime(new Date(2026, 9, 5, 7, 0, 0));
    const first = await endSleep(started.id);
    const second = await endSleep(started.id);

    expect(first).toBeDefined();
    expect(second).toBeUndefined();
    expect((await getAllSleep())[0].endedAt).toBe(first?.endedAt);
  });

  it("restores an undone night onto the night it belongs to, not today", async () => {
    const started = await startSleep();

    jest.setSystemTime(new Date(2026, 9, 5, 7, 0, 0));
    const ended = (await endSleep(started.id))!;

    await deleteSleepSession(ended.id);
    expect(await getAllSleep()).toHaveLength(0);

    await restoreSleepSession(ended);

    const night = await getDailyActivity("2026-10-04");
    expect(night.sleep.map((s) => s.id)).toEqual([ended.id]);

    const today = await getDailyActivity(addDaysToKey("2026-10-04", 1));
    expect(today.sleep ?? []).toHaveLength(0);
  });

  it("still closes a same-day nap", async () => {
    jest.setSystemTime(new Date(2026, 9, 4, 14, 0, 0));
    const nap = await startSleep();

    jest.setSystemTime(new Date(2026, 9, 4, 14, 40, 0));
    const ended = await endSleep(nap.id);

    expect(ended).toBeDefined();
    expect(
      new Date(ended!.endedAt!).getTime() - new Date(ended!.startedAt).getTime(),
    ).toBe(40 * 60_000);
  });
});
