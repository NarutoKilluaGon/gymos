import {
  getAllDailyActivities,
  getDailyActivity,
  readAllDailyActivitiesUnlocked,
  readDailyActivityUnlocked,
  withDailyLock,
  writeDailyActivityUnlocked,
} from "@/storage/daily";
import { appendEvent } from "@/storage/events";
import type { SleepSession } from "@/types/gymos";
import {
  addDaysToKey,
  dateKeyFromTimestamp,
  getTodayKey,
  timestampForKey,
} from "@/utils/date";
import { createId } from "@/utils/id";

/** The manual sleep form: a night's bedtime and wake time. */
export type SleepLogInput = {
  /** The evening the night began, as a local "YYYY-MM-DD" key. */
  dateKey: string;
  /** Local "HH:MM". */
  bedtime: string;
  /** Local "HH:MM"; earlier than `bedtime` means the next morning. */
  wakeTime: string;
  quality?: SleepSession["quality"];
  rested?: boolean;
};

const MAX_SLEEP_MS = 24 * 3_600_000;

/**
 * Turn a night's clock times into one absolute window.
 *
 * A wake time at or before the bedtime belongs to the following morning
 * (23:15 → 06:45), which is the whole point of a sleep log; a wake time
 * after it (01:00 → 08:00) stays on the chosen day. Using the local
 * helpers keeps the window correct across DST changes.
 */
export function sleepWindowFor(input: SleepLogInput): {
  startedAt: string;
  endedAt: string;
} {
  const startedAt = timestampForKey(input.dateKey, input.bedtime);
  const wakeDay =
    input.wakeTime > input.bedtime
      ? input.dateKey
      : addDaysToKey(input.dateKey, 1);

  return { startedAt, endedAt: timestampForKey(wakeDay, input.wakeTime) };
}

function durationOf(startedAt: string, endedAt: string): number {
  return new Date(endedAt).getTime() - new Date(startedAt).getTime();
}

function assertValidWindow(startedAt: string, endedAt: string): number {
  const durationMs = durationOf(startedAt, endedAt);

  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error("Wake time must be after bedtime");
  }

  // Equal clock times would otherwise resolve to a 24-hour night.
  if (durationMs >= MAX_SLEEP_MS) {
    throw new Error("A sleep session must be shorter than 24 hours");
  }

  return durationMs;
}

export async function startSleep(): Promise<SleepSession> {
  const saved = await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(
      getTodayKey(),
    );

    const startedAt = new Date().toISOString();

    const session: SleepSession = {
      id: createId(),
      startedAt,
    };

    if (!Array.isArray(activity.sleep)) {
      activity.sleep = [];
    }

    activity.sleep.push(session);

    await writeDailyActivityUnlocked(activity);

    return session;
  });

  await appendEvent("sleep.started", {
    sleepId: saved.id,
    startedAt: saved.startedAt,
  });

  return saved;
}

/**
 * Close an open sleep session.
 *
 * The session is looked up across every day bucket, not just today: a
 * night that started before midnight is filed under the day it started,
 * so looking only in today's bucket left every overnight session open
 * forever ("Going to sleep" could never be turned off).
 */
export async function endSleep(
  sleepId: string,
): Promise<SleepSession | undefined> {
  const ended = await withDailyLock(async () => {
    const data = await readAllDailyActivitiesUnlocked();

    let bucketKey: string | undefined;

    for (const [dateKey, record] of Object.entries(data)) {
      if (
        Array.isArray(record.sleep) &&
        record.sleep.some((item) => item?.id === sleepId)
      ) {
        bucketKey = dateKey;
        break;
      }
    }

    if (!bucketKey) {
      return undefined;
    }

    const activity = await readDailyActivityUnlocked(bucketKey);

    const session = activity.sleep.find(
      (item) => item.id === sleepId,
    );

    if (!session || session.endedAt) {
      return undefined;
    }

    session.endedAt = new Date().toISOString();

    await writeDailyActivityUnlocked(activity);

    return {
      session,
      durationMs:
        new Date(session.endedAt).getTime() -
        new Date(session.startedAt).getTime(),
    };
  });

  if (!ended) {
    return undefined;
  }

  await appendEvent("sleep.ended", {
    sleepId,
    durationMs: ended.durationMs,
  });

  return ended.session;
}

/**
 * Log a completed sleep session of a given duration,
 * ending "now". Used by the quick-add sheet.
 *
 * The session is filed under `dateKey`, so an overnight session begun
 * before midnight lands in the day it started, and dates are resolved
 * at call time, not from a cached render value.
 */
export async function logSleepDuration(
  hours: number,
  minutes: number,
  dateKey: string,
): Promise<SleepSession> {
  const durationMs =
    (hours * 60 + minutes) * 60 * 1000;

  const endedAt = new Date();
  const startedAt = new Date(
    endedAt.getTime() - durationMs,
  );

  const saved = await withDailyLock(async () => {
    const store = await readDailyActivityUnlocked(dateKey);

    const session: SleepSession = {
      id: createId(),
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
    };

    if (!Array.isArray(store.sleep)) {
      store.sleep = [];
    }

    store.sleep.push(session);

    await writeDailyActivityUnlocked(store);

    return session;
  });

  await appendEvent("sleep.ended", {
    sleepId: saved.id,
    durationMs,
  });

  return saved;
}

/**
 * Log a complete night from clock times. Filed under the evening it
 * started, so a night that crosses midnight still belongs to that night.
 */
export async function logSleepSession(
  input: SleepLogInput,
): Promise<SleepSession> {
  const { startedAt, endedAt } = sleepWindowFor(input);
  const durationMs = assertValidWindow(startedAt, endedAt);
  const dateKey = dateKeyFromTimestamp(startedAt) ?? input.dateKey;

  const session: SleepSession = {
    id: createId(),
    startedAt,
    endedAt,
    ...(input.quality !== undefined ? { quality: input.quality } : {}),
    ...(input.rested !== undefined ? { rested: input.rested } : {}),
  };

  await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(dateKey);

    if (!Array.isArray(activity.sleep)) {
      activity.sleep = [];
    }

    activity.sleep.push(session);
    await writeDailyActivityUnlocked(activity);
  });

  await appendEvent("sleep.ended", {
    sleepId: session.id,
    durationMs,
  });

  return session;
}

/**
 * Edit a completed night.
 *
 * The session is located across every bucket (it may live under
 * yesterday), removed from the one it was in and inserted under the day
 * its new start belongs to. A session that was moved to another date is
 * therefore never left behind as a duplicate. Open sessions cannot be
 * edited — close them first.
 */
export async function updateSleepSession(
  sleepId: string,
  input: SleepLogInput,
): Promise<SleepSession | undefined> {
  const { startedAt, endedAt } = sleepWindowFor(input);
  const durationMs = assertValidWindow(startedAt, endedAt);
  const newKey = dateKeyFromTimestamp(startedAt) ?? input.dateKey;

  const updated = await withDailyLock(async () => {
    const data = await readAllDailyActivitiesUnlocked();

    let oldKey: string | undefined;
    let existing: SleepSession | undefined;

    for (const [dateKey, record] of Object.entries(data)) {
      if (!Array.isArray(record.sleep)) continue;

      const found = record.sleep.find((item) => item?.id === sleepId);
      if (found) {
        oldKey = dateKey;
        existing = found;
        break;
      }
    }

    if (!oldKey || !existing || !existing.endedAt) {
      return undefined;
    }

    const next: SleepSession = {
      id: sleepId,
      startedAt,
      endedAt,
      ...(input.quality !== undefined ? { quality: input.quality } : {}),
      ...(input.rested !== undefined ? { rested: input.rested } : {}),
    };

    const oldActivity = await readDailyActivityUnlocked(oldKey);
    oldActivity.sleep = oldActivity.sleep.filter((item) => item.id !== sleepId);
    await writeDailyActivityUnlocked(oldActivity);

    const target = await readDailyActivityUnlocked(newKey);
    if (!Array.isArray(target.sleep)) {
      target.sleep = [];
    }
    target.sleep.push(next);
    await writeDailyActivityUnlocked(target);

    return next;
  });

  if (updated) {
    await appendEvent("sleep.edited", {
      sleepId,
      durationMs,
    });
  }

  return updated;
}

export async function deleteSleepSession(
  sleepId: string,
): Promise<void> {
  const deleted = await withDailyLock(async () => {
    const data = await readAllDailyActivitiesUnlocked();

    for (const activity of Object.values(data)) {
      if (!Array.isArray(activity.sleep)) {
        continue;
      }

      if (!activity.sleep.some((item) => item.id === sleepId)) {
        continue;
      }

      activity.sleep = activity.sleep.filter(
        (item) => item.id !== sleepId,
      );

      await writeDailyActivityUnlocked(activity);
      return true;
    }

    return false;
  });

  if (deleted) {
    await appendEvent("sleep.deleted", { sleepId });
  }
}

/** Restore a previously deleted sleep session. */
export async function restoreSleepSession(
  session: SleepSession,
): Promise<void> {
  await withDailyLock(async () => {
    // Put it back on the night it belongs to, not on today.
    const activity = await readDailyActivityUnlocked(
      dateKeyFromTimestamp(session.startedAt) ?? getTodayKey(),
    );
    if (!Array.isArray(activity.sleep)) {
      activity.sleep = [];
    }
    if (!activity.sleep.some((item) => item.id === session.id)) {
      activity.sleep.push(session);
      await writeDailyActivityUnlocked(activity);
    }
  });
}

export async function getTodaySleep(): Promise<SleepSession[]> {
  const activity = await getDailyActivity(getTodayKey());

  return Array.isArray(activity.sleep)
    ? activity.sleep
    : [];
}

export async function getAllSleep(): Promise<SleepSession[]> {
  const data = await getAllDailyActivities();

  return Object.values(data)
    .flatMap((activity) =>
      Array.isArray(activity.sleep)
        ? activity.sleep
        : [],
    )
    .sort(
      (a, b) =>
        new Date(b.startedAt).getTime() -
        new Date(a.startedAt).getTime(),
    );
}