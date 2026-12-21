import AsyncStorage from "@react-native-async-storage/async-storage";

import { createMutex } from "@/storage/mutex";
import type {
  AppEvent,
  EventPayload,
  EventType,
} from "@/types/events";
import { createId } from "@/utils/id";

const EVENTS_STORAGE_KEY = "@gymos/events";

/**
 * Rolling window to keep the event log bounded.
 * Even a heavy user logging ~50 events/day gets 200 days
 * of history before the oldest events roll off.
 */
const MAX_EVENTS = 10_000;

type StoredEvents = AppEvent[];

/**
 * Serializes every read → modify → write against `@gymos/events`:
 * each append snapshots the whole log, so without this lock two
 * overlapping appends would each persist their own stale snapshot
 * and silently drop the other's event (a lost update). Leaf lock —
 * its task never acquires another mutex, so it is safe to call from
 * inside a daily-locked transaction.
 */
const eventsMutex = createMutex();

/**
 * Append an event to the log. Events are permanent by design —
 * there is no delete or update operation.
 */
export async function appendEvent<
  T extends EventType,
>(
  type: T,
  payload: EventPayload[T],
): Promise<AppEvent<T>> {
  const event: AppEvent<T> = {
    id: createId(),
    type,
    timestamp: new Date().toISOString(),
    payload,
  };

  try {
    await eventsMutex.runExclusive(async () => {
      const existing =
        await AsyncStorage.getItem(
          EVENTS_STORAGE_KEY,
        );

      const events: StoredEvents = existing
        ? (JSON.parse(existing) as StoredEvents)
        : [];

      events.push(event);

      if (events.length > MAX_EVENTS) {
        events.splice(0, events.length - MAX_EVENTS);
      }

      await AsyncStorage.setItem(
        EVENTS_STORAGE_KEY,
        JSON.stringify(events),
      );
    });
  } catch (error) {
    // The event log is best-effort (derived from the primary stores and
    // bounded by MAX_EVENTS). Never let a failed append reject: the caller's
    // save/delete already committed, and surfacing this as an error makes
    // the user retry and duplicate the record.
    if (__DEV__) console.error(`Failed to append event: ${type}`, error);
  }

  return event;
}

export const recordEvent = appendEvent;

export async function getEvents(
  filter?: {
    type?: EventType;
    since?: string;
    limit?: number;
  },
): Promise<AppEvent[]> {
  const existing =
    await AsyncStorage.getItem(
      EVENTS_STORAGE_KEY,
    );

  let events: AppEvent[] = existing
    ? (JSON.parse(existing) as AppEvent[])
    : [];

  if (filter?.type) {
    events = events.filter(
      (event) => event.type === filter.type,
    );
  }

  if (filter?.since) {
    const sinceTime = new Date(filter.since).getTime();

    events = events.filter(
      (event) =>
        new Date(event.timestamp).getTime() >=
        sinceTime,
    );
  }

  events.sort(
    (a, b) =>
      new Date(a.timestamp).getTime() -
      new Date(b.timestamp).getTime(),
  );

  if (filter?.limit) {
    events = events.slice(-filter.limit);
  }

  return events;
}