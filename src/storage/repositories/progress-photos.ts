import { Directory, File, Paths } from "expo-file-system";

import { appendEvent } from "@/storage/events";
import { createMutex } from "@/storage/mutex";
import { getStorage, setStorage } from "@/storage/storage";
import type { PhotoKind, ProgressPhoto } from "@/types/gymos";
import { getTodayKey } from "@/utils/date";
import { createId } from "@/utils/id";

const PHOTOS_KEY = "@gymos/progress-photos";

export function normalizeProgressPhoto(raw: unknown): ProgressPhoto | null {
  if (typeof raw !== "object" || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== "string" || typeof p.uri !== "string") return null;
  const kind =
    p.kind === "front" || p.kind === "side" || p.kind === "back" || p.kind === "custom" || p.kind === "workout"
      ? (p.kind as PhotoKind)
      : undefined;
  const pose = typeof p.pose === "string" ? p.pose : undefined;
  const sessionId = typeof p.sessionId === "string" ? p.sessionId : undefined;
  const note = typeof p.note === "string" ? p.note : undefined;
  const date =
    typeof p.date === "string"
      ? p.date
      : typeof p.createdAt === "string"
        ? p.createdAt.slice(0, 10)
        : getTodayKey();
  const timestamp =
    typeof p.timestamp === "string"
      ? p.timestamp
      : typeof p.createdAt === "string"
        ? p.createdAt
        : new Date().toISOString();

  return {
    id: p.id,
    uri: p.uri,
    date,
    timestamp,
    ...(kind ? { kind } : {}),
    ...(pose ? { pose } : {}),
    ...(note ? { note } : {}),
    ...(sessionId ? { sessionId } : {}),
  };
}

/** Serializes every read -> modify -> write of PHOTOS_KEY so overlapping
 *  add/delete calls can't each persist a stale snapshot (lost update or
 *  resurrected record). getProgressPhotos() is a plain read and does not
 *  take this lock, so it is safe to call from inside a task. */
const photosMutex = createMutex();

/** Best-effort removal of a file this call created. Never throws: cleanup
 *  must not mask the error that triggered it. */
function discardCreatedFile(file: File): void {
  try {
    if (file.exists) {
      file.delete();
    }
  } catch (error) {
    if (__DEV__) console.error("Couldn't clean up progress photo file", error);
  }
}

function photosDirectory(): Directory {
  return new Directory(Paths.document, "progress-photos");
}

export async function getProgressPhotos(): Promise<ProgressPhoto[]> {
  const stored = (await getStorage<unknown[]>(PHOTOS_KEY)) ?? [];

  return stored
    .map(normalizeProgressPhoto)
    .filter((p): p is ProgressPhoto => p !== null)
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() -
        new Date(a.timestamp).getTime(),
    );
}

export async function addProgressPhoto(
  sourceUriOrObj:
    | string
    | {
        uri: string;
        kind?: PhotoKind;
        pose?: string;
        sessionId?: string;
        note?: string;
        notes?: string;
        date?: string;
      },
  extraArg?: {
    kind?: PhotoKind;
    pose?: string;
    sessionId?: string;
    note?: string;
  },
): Promise<ProgressPhoto> {
  const isObj = typeof sourceUriOrObj === "object" && sourceUriOrObj !== null;
  const sourceUri = isObj ? sourceUriOrObj.uri : sourceUriOrObj;
  const extra = isObj
    ? {
        kind: sourceUriOrObj.kind,
        pose: sourceUriOrObj.pose,
        sessionId: sourceUriOrObj.sessionId,
        note: sourceUriOrObj.note ?? sourceUriOrObj.notes,
      }
    : extraArg;
  const photoDate = isObj && sourceUriOrObj.date ? sourceUriOrObj.date : getTodayKey();

  const dir = photosDirectory();

  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }

  const id = createId();
  const destination = new File(dir, `${id}.jpg`);

  const source = new File(sourceUri);

  if (!source.exists) {
    throw new Error("Picked photo could not be read");
  }

  await source.copy(destination);

  // `destination` was created by the copy above, so it is ours to remove if
  // the record never becomes durable (a file with no record is unreachable).
  try {
    const photo: ProgressPhoto = {
      id,
      uri: destination.uri,
      date: photoDate,
      timestamp: new Date().toISOString(),
      ...(extra?.note ? { note: extra.note } : {}),
      ...(extra?.kind ? { kind: extra.kind } : {}),
      ...(extra?.pose ? { pose: extra.pose } : {}),
      ...(extra?.sessionId ? { sessionId: extra.sessionId } : {}),
    };

    // The copy above stays outside the lock (it is slow and doesn't touch
    // the list); only the record read-modify-write is serialized.
    await photosMutex.runExclusive(async () => {
      const current = await getProgressPhotos();

      await setStorage(PHOTOS_KEY, [...current, photo]);
    });

    await appendEvent("photo.added", {
      photoId: photo.id,
      date: photo.date,
      kind: photo.kind,
    });

    return photo;
  } catch (error) {
    discardCreatedFile(destination);

    throw error;
  }
}

/** Update pose tag, body-part kind, or optional measurement caption after upload. */
export async function updateProgressPhoto(
  id: string,
  patch: Partial<Pick<ProgressPhoto, "kind" | "pose" | "note">>,
): Promise<ProgressPhoto | null> {
  const updated = await photosMutex.runExclusive(async () => {
    const current = await getProgressPhotos();
    let found: ProgressPhoto | null = null;
    const next = current.map((item) => {
      if (item.id !== id) return item;
      found = {
        ...item,
        ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
        ...(patch.pose !== undefined ? { pose: patch.pose } : {}),
        ...(patch.note !== undefined ? { note: patch.note } : {}),
      };
      return found;
    });
    if (found) {
      await setStorage(PHOTOS_KEY, next);
    }
    return found;
  });

  if (updated) {
    const photo = updated as ProgressPhoto;
    await appendEvent("photo.updated", {
      photoId: photo.id,
      kind: photo.kind,
      pose: photo.pose,
      note: photo.note,
    });
  }
  return updated;
}

export async function deleteProgressPhoto(
  id: string,
): Promise<void> {
  // The whole record mutation is one serialized transaction. The file is
  // deleted after the lock is released: it needs no serialization.
  const photo = await photosMutex.runExclusive(async () => {
    const current = await getProgressPhotos();

    const found = current.find((item) => item.id === id);

    // Commit the metadata removal before touching the file: the record is
    // the source of truth, so a failed write must leave record and file
    // both intact (retryable) — never a record pointing at a deleted file.
    await setStorage(
      PHOTOS_KEY,
      current.filter((item) => item.id !== id),
    );

    return found;
  });

  if (photo) {
    await appendEvent("photo.deleted", { photoId: id });

    const file = new File(photo.uri);

    try {
      if (file.exists) {
        file.delete();
      }
    } catch (error) {
      // Best-effort cleanup: the record is already gone, so a leftover
      // file is an orphan no view or export can reach (exports iterate
      // records, not the directory). Failing here would report an error
      // for a delete that already succeeded.
      if (__DEV__) {
        console.error(
          "Couldn't delete progress photo file",
          error,
        );
      }
    }
  }
}