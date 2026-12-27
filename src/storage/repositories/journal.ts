import {
  getAllDailyActivities,
  getDailyActivity,
  readAllDailyActivitiesUnlocked,
  readDailyActivityUnlocked,
  withDailyLock,
  writeDailyActivityUnlocked,
} from "@/storage/daily";
import { appendEvent } from "@/storage/events";
import type { JournalEntry } from "@/types/gymos";
import { getTodayKey, timestampForKey } from "@/utils/date";
import { createId } from "@/utils/id";

export async function addJournalEntry(
  text: string,
  mood?: JournalEntry["mood"],
  dateKey?: string,
): Promise<JournalEntry> {
  const today = getTodayKey();
  const targetKey = dateKey && dateKey <= today ? dateKey : today;
  const entryTimestamp =
    targetKey === today
      ? new Date().toISOString()
      : timestampForKey(targetKey, "20:00");

  const saved = await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(targetKey);

    const entry: JournalEntry = {
      id: createId(),
      text,
      mood,
      timestamp: entryTimestamp,
    };

    if (!Array.isArray(activity.journal)) {
      activity.journal = [];
    }

    activity.journal.push(entry);

    await writeDailyActivityUnlocked(activity);

    return entry;
  });

  await appendEvent("journal.logged", {
    journalId: saved.id,
    textLength: text.length,
    ...(mood ? { mood } : {}),
  });

  return saved;
}

export async function updateJournalEntry(
  journalId: string,
  text: string,
): Promise<void> {
  let changed = false;
  await withDailyLock(async () => {
    const data = await readAllDailyActivitiesUnlocked();

    for (const activity of Object.values(data)) {
      if (!Array.isArray(activity.journal)) continue;
      const idx = activity.journal.findIndex((item) => item.id === journalId);
      if (idx < 0) continue;

      activity.journal = activity.journal.map((item, i) =>
        i === idx ? { ...item, text } : item,
      );
      await writeDailyActivityUnlocked(activity);
      changed = true;
      return;
    }
  });

  if (changed) {
    await appendEvent("journal.updated", {
      journalId,
      textLength: text.length,
    });
  }
}

export async function togglePinJournalEntry(
  journalId: string,
): Promise<boolean | null> {
  let nextPinned: boolean | null = null;
  await withDailyLock(async () => {
    const data = await readAllDailyActivitiesUnlocked();

    for (const activity of Object.values(data)) {
      if (!Array.isArray(activity.journal)) continue;
      const found = activity.journal.find((item) => item.id === journalId);
      if (!found) continue;

      nextPinned = !found.pinned;
      activity.journal = activity.journal.map((item) =>
        item.id === journalId ? { ...item, pinned: nextPinned! } : item,
      );
      await writeDailyActivityUnlocked(activity);
      return;
    }
  });

  if (nextPinned !== null) {
    await appendEvent("journal.pinned", {
      journalId,
      pinned: nextPinned,
    });
  }
  return nextPinned;
}

/** Persist Notion-style manual order for personal notes within one day. */
export async function reorderDayJournalEntries(
  dateKey: string,
  orderedIds: readonly string[],
): Promise<void> {
  await withDailyLock(async () => {
    const activity = await readDailyActivityUnlocked(dateKey);
    if (!Array.isArray(activity.journal) || activity.journal.length < 2) return;

    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    activity.journal = activity.journal.map((entry) => ({
      ...entry,
      order: orderMap.get(entry.id) ?? entry.order ?? 999,
    }));
    await writeDailyActivityUnlocked(activity);
  });
}

export async function getPinnedJournalEntries(): Promise<JournalEntry[]> {
  const all = await getAllJournalEntries();
  return all.filter((entry) => Boolean(entry.pinned));
}

export function formatJournalMarkdown(
  title: string,
  entries: readonly JournalEntry[],
): string {
  const lines = [`# ${title}`, ""];
  for (const entry of entries) {
    const d = new Date(entry.timestamp);
    const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const meta = [
      time,
      entry.mood ? `Mood: ${entry.mood}` : "",
      entry.pinned ? "Pinned" : "",
    ]
      .filter(Boolean)
      .join(" · ");
    lines.push(`- **${meta}** — ${entry.text}`);
  }
  return lines.join("\n");
}

export async function deleteJournalEntry(
  journalId: string,
): Promise<void> {
  await withDailyLock(async () => {
    const data = await readAllDailyActivitiesUnlocked();

    for (const activity of Object.values(data)) {
      if (!Array.isArray(activity.journal)) {
        continue;
      }

      if (!activity.journal.some((item) => item.id === journalId)) {
        continue;
      }

      activity.journal = activity.journal.filter(
        (item) => item.id !== journalId,
      );

      await writeDailyActivityUnlocked(activity);
      return;
    }
  });
}

export async function getTodayJournal(): Promise<JournalEntry[]> {
  const activity = await getDailyActivity(getTodayKey());

  return Array.isArray(activity.journal)
    ? activity.journal
    : [];
}

export async function getAllJournalEntries(): Promise<JournalEntry[]> {
  const data = await getAllDailyActivities();

  return Object.values(data)
    .flatMap((activity) =>
      Array.isArray(activity.journal)
        ? activity.journal
        : [],
    )
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() -
        new Date(a.timestamp).getTime(),
    );
}