import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { getAllMeals } from "@/storage/repositories/meals";
import { getAllSessions } from "@/storage/repositories/workout-sessions";

const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";
const KEY_PREFIX = "@gymos/";
const PHOTOS_KEY = "@gymos/progress-photos";

/**
 * Lossless JSON snapshot of every `@gymos/*` storage key.
 * The shape is versioned so a future import can validate the format.
 */
export type ExportBundle = {
  app: "gymos";
  format: 1;
  version: string;
  exportedAt: string;
  data: Record<string, unknown>;
  /** Progress photo bytes keyed by photo ID (base64). Only present when
   *  at least one photo file was collected; older exports without the
   *  field still import unchanged. */
  files?: Record<string, string>;
};

/** Best-effort base64 snapshot of every progress photo file. Missing or
 *  unreadable files are skipped so one bad photo can't fail the export —
 *  its metadata still ships and the import leaves that uri untouched. */
async function collectPhotoFiles(
  photos: unknown,
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};

  if (!Array.isArray(photos)) {
    return files;
  }

  for (const photo of photos) {
    if (typeof photo !== "object" || photo === null) continue;

    const id = (photo as { id?: unknown }).id;
    const uri = (photo as { uri?: unknown }).uri;

    if (typeof id !== "string" || typeof uri !== "string") continue;

    try {
      const file = new File(uri);

      if (!file.exists) continue;

      files[id] = await file.base64();
    } catch {
      // Skip unreadable photo files; their metadata still exports.
    }
  }

  return files;
}

export async function estimatePhotosExportSize(): Promise<{ count: number; bytes: number; formatted: string }> {
  try {
    const raw = await AsyncStorage.getItem(PHOTOS_KEY);
    if (!raw) return { count: 0, bytes: 0, formatted: "0 KB" };
    const photos = JSON.parse(raw);
    if (!Array.isArray(photos)) return { count: 0, bytes: 0, formatted: "0 KB" };
    let bytes = 0;
    let count = 0;
    for (const p of photos) {
      if (p && typeof p.uri === "string") {
        try {
          const file = new File(p.uri);
          if (file.exists) {
            bytes += file.size ?? 0;
            count++;
          }
        } catch {
          // Ignore
        }
      }
    }
    const mb = bytes / (1024 * 1024);
    const formatted = mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
    return { count, bytes, formatted };
  } catch {
    return { count: 0, bytes: 0, formatted: "0 KB" };
  }
}

export async function buildExport(options?: { includePhotos?: boolean }): Promise<ExportBundle> {
  const includePhotos = options?.includePhotos ?? false;
  const keys = (await AsyncStorage.getAllKeys()).filter(
    (key) => key.startsWith(KEY_PREFIX),
  );

  const pairs = await AsyncStorage.multiGet(keys);

  const data: Record<string, unknown> = {};

  for (const [key, raw] of pairs) {
    if (raw === null) continue;

    try {
      data[key] = JSON.parse(raw) as unknown;
    } catch {
      // Keep the raw string if a key holds non-JSON data.
      data[key] = raw;
    }
  }

  const files = includePhotos ? await collectPhotoFiles(data[PHOTOS_KEY]) : {};

  const bundle: ExportBundle = {
    app: "gymos",
    format: 1,
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };

  // Only carry `files` when at least one blob was collected, so
  // photoless exports keep the original minimal shape.
  if (Object.keys(files).length > 0) {
    bundle.files = files;
  }

  return bundle;
}

export const LAST_EXPORT_KEY = "@gymos/last-export-at";
export const DISMISSED_EXPORT_NUDGE_KEY = "@gymos/dismissed-export-nudge-at";

export async function getLastExportDate(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_EXPORT_KEY);
  } catch {
    return null;
  }
}

export async function recordExportTimestamp(): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString());
  } catch {
    // Best-effort
  }
}

export async function dismissExportNudge(): Promise<void> {
  try {
    await AsyncStorage.setItem(DISMISSED_EXPORT_NUDGE_KEY, new Date().toISOString());
  } catch {
    // Best-effort
  }
}

export async function shouldShowExportNudge(
  sessionCount?: number,
  mealCount?: number,
): Promise<boolean> {
  try {
    let sc = sessionCount;
    let mc = mealCount;
    if (sc === undefined) {
      const sessions = await getAllSessions();
      sc = sessions.length;
    }
    if (mc === undefined) {
      const meals = await getAllMeals();
      mc = meals.length;
    }
    if (sc < 10 && mc < 20) return false;

    const dismissed = await AsyncStorage.getItem(DISMISSED_EXPORT_NUDGE_KEY);
    if (dismissed) {
      const daysSinceDismiss = Math.floor(
        (Date.now() - new Date(dismissed).getTime()) / 86_400_000,
      );
      if (daysSinceDismiss < 14) return false;
    }

    const lastExport = await getLastExportDate();
    if (!lastExport) return true;

    const daysSinceExport = Math.floor(
      (Date.now() - new Date(lastExport).getTime()) / 86_400_000,
    );
    return daysSinceExport >= 30;
  } catch {
    return false;
  }
}

export async function exportToFile(options?: { includePhotos?: boolean }): Promise<string> {
  const bundle = await buildExport(options);
  const payload = JSON.stringify(bundle, null, 2);

  const stamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .slice(0, 19);

  const file = new File(Paths.cache, `gymos-export-${stamp}.json`);
  file.create({ overwrite: true });
  file.write(payload);

  await recordExportTimestamp();

  return file.uri;
}

export async function shareExport(options?: { includePhotos?: boolean }): Promise<void> {
  const uri = await exportToFile(options);

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing not available");
  }

  await Sharing.shareAsync(uri, {
    mimeType: "application/json",
    dialogTitle: "Export GymOS data",
  });
}