import { appendEvent } from "@/storage/events";
import { getStorage, setStorage } from "@/storage/storage";

const CUES_KEY = "gymos.exercise-cues.v1";

/**
 * Persistent per-exercise cues ("pinned" form/setup reminders) shown every
 * time the exercise appears in a workout — separate from one-time session notes.
 */
export async function getAllExerciseCues(): Promise<Record<string, string>> {
  const raw = await getStorage<Record<string, string>>(CUES_KEY);
  return raw && typeof raw === "object" ? raw : {};
}

export async function getExerciseCue(exerciseId: string): Promise<string> {
  const all = await getAllExerciseCues();
  return all[exerciseId] ?? "";
}

export async function setExerciseCue(
  exerciseId: string,
  cue: string,
): Promise<Record<string, string>> {
  const all = await getAllExerciseCues();
  const previous = all[exerciseId] ?? "";
  const trimmed = cue.trim();
  const next = { ...all };
  if (trimmed) {
    next[exerciseId] = trimmed;
  } else {
    delete next[exerciseId];
  }
  await setStorage(CUES_KEY, next);
  if (previous !== trimmed) {
    await appendEvent("target.changed", {
      module: "forge",
      key: `cue:${exerciseId}`,
      from: previous,
      to: trimmed,
    });
  }
  return next;
}
