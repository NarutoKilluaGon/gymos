import { appendEvent } from "@/storage/events";
import { getStorage, setStorage } from "@/storage/storage";
import type { DailyMoodCheckIn } from "@/types/experiments";

const MOOD_KEY = "@gymos/mood-checkins";

const MOODS = ["low", "meh", "okay", "good", "great"] as const;
const ENERGIES = ["low", "steady", "charged"] as const;

export function normalizeMoodCheckIn(raw: unknown): DailyMoodCheckIn | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
  if (typeof r.mood !== "string" || !(MOODS as readonly string[]).includes(r.mood)) return null;
  return {
    date: r.date,
    mood: r.mood as DailyMoodCheckIn["mood"],
    ...(typeof r.energy === "string" && (ENERGIES as readonly string[]).includes(r.energy)
      ? { energy: r.energy as DailyMoodCheckIn["energy"] }
      : {}),
    ...(Array.isArray(r.tags) ? { tags: r.tags.filter((t): t is string => typeof t === "string") } : {}),
    ...(typeof r.note === "string" && r.note.trim() ? { note: r.note.trim() } : {}),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date().toISOString(),
  };
}

export async function getAllMoodCheckIns(): Promise<DailyMoodCheckIn[]> {
  const raw = await getStorage<unknown>(MOOD_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeMoodCheckIn)
    .filter((item): item is DailyMoodCheckIn => item !== null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function getMoodCheckIn(date: string): Promise<DailyMoodCheckIn | null> {
  const all = await getAllMoodCheckIns();
  return all.find((m) => m.date === date) ?? null;
}

export async function saveMoodCheckIn(input: {
  date: string;
  mood: DailyMoodCheckIn["mood"];
  energy?: DailyMoodCheckIn["energy"];
  tags?: string[];
  note?: string;
}): Promise<DailyMoodCheckIn> {
  const all = await getAllMoodCheckIns();
  const entry: DailyMoodCheckIn = {
    date: input.date,
    mood: input.mood,
    ...(input.energy ? { energy: input.energy } : {}),
    ...(input.tags?.length ? { tags: input.tags } : {}),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    updatedAt: new Date().toISOString(),
  };
  const next = [entry, ...all.filter((m) => m.date !== input.date)];
  await setStorage(MOOD_KEY, next);
  await appendEvent("mood.logged", {
    date: entry.date,
    mood: entry.mood,
    energy: entry.energy,
    tags: entry.tags,
  });
  return entry;
}
