import { recordEvent } from "@/storage/events";
import { createMutex } from "@/storage/mutex";
import { getStorage, setStorage } from "@/storage/storage";
import {
  normalizeSettings,
  settingsFromLegacy,
} from "@/services/nourish/targets";
import type { NourishSettings } from "@/types/nourish";

const SETTINGS_KEY = "@gymos/nourish-settings";
/** Pre-Nourish records. Read once to seed settings, never written. */
const LEGACY_TARGETS_KEY = "@gymos/nutrition-targets";
const LEGACY_PROFILE_KEY = "@gymos/nutrition-profile";

const settingsMutex = createMutex();

async function readUnlocked(): Promise<NourishSettings> {
  const stored = await getStorage<unknown>(SETTINGS_KEY);

  if (stored !== null) {
    return normalizeSettings(stored);
  }

  // First open after the switch: seed from the old targets so nobody
  // starts over. Persisted right away so later reads are stable.
  const [targets, profile] = await Promise.all([
    getStorage<unknown>(LEGACY_TARGETS_KEY).catch(() => null),
    getStorage<unknown>(LEGACY_PROFILE_KEY).catch(() => null),
  ]);
  const seeded = settingsFromLegacy(targets, profile);

  await setStorage(SETTINGS_KEY, seeded);

  return seeded;
}

export async function getNourishSettings(): Promise<NourishSettings> {
  return settingsMutex.runExclusive(readUnlocked);
}

function preservePreviousTargetHistory(
  current: NourishSettings,
  next: NourishSettings,
  now: Date = new Date(),
): NourishSettings {
  const targetChanged =
    current.kcal !== next.kcal ||
    current.protein !== next.protein ||
    current.split !== next.split ||
    current.cardioReturn !== next.cardioReturn ||
    current.weeklyRate !== next.weeklyRate;

  if (!targetChanged) return next;

  // Caller already updated targetHistory explicitly (e.g. via withChange).
  if ((next.targetHistory?.length ?? 0) > (current.targetHistory?.length ?? 0)) {
    return next;
  }

  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayKey = fmt(now);
  const yesterdayKey = fmt(new Date(now.getTime() - 86_400_000));

  const existing = next.targetHistory ?? current.targetHistory ?? [];
  const hasPrior = existing.some((e) => e.effectiveDate < todayKey);
  const baseline = hasPrior
    ? []
    : [
        {
          effectiveDate: yesterdayKey,
          kcal: current.kcal,
          protein: current.protein,
          split: current.split,
          cardioReturn: current.cardioReturn,
          weeklyRate: current.weeklyRate,
          recordedAt: now.toISOString(),
          note: "Previous target before change",
        },
      ];

  const todayEntry = {
    effectiveDate: todayKey,
    kcal: next.kcal,
    protein: next.protein,
    split: next.split,
    cardioReturn: next.cardioReturn,
    weeklyRate: next.weeklyRate,
    recordedAt: now.toISOString(),
  };

  return {
    ...next,
    targetHistory: [
      ...existing.filter((e) => e.effectiveDate !== todayKey),
      ...baseline,
      todayEntry,
    ].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)),
  };
}

export async function saveNourishSettings(
  settings: NourishSettings,
): Promise<NourishSettings> {
  return settingsMutex.runExclusive(async () => {
    const current = await readUnlocked();
    const normalized = preservePreviousTargetHistory(
      current,
      normalizeSettings(settings),
    );

    await setStorage(SETTINGS_KEY, normalized);

    if (current.kcal !== normalized.kcal) {
      await recordEvent("target.changed", {
        module: "nourish",
        key: "kcal",
        from: current.kcal,
        to: normalized.kcal,
      });
    }
    if (current.protein !== normalized.protein) {
      await recordEvent("target.changed", {
        module: "nourish",
        key: "protein",
        from: current.protein,
        to: normalized.protein,
      });
    }

    return normalized;
  });
}

/** Apply a transformation atomically (read → change → write). */
export async function updateNourishSettings(
  change: (current: NourishSettings) => NourishSettings,
): Promise<NourishSettings> {
  return settingsMutex.runExclusive(async () => {
    const current = await readUnlocked();
    const next = preservePreviousTargetHistory(
      current,
      normalizeSettings(change(current)),
    );

    await setStorage(SETTINGS_KEY, next);

    if (current.kcal !== next.kcal) {
      await recordEvent("target.changed", {
        module: "nourish",
        key: "kcal",
        from: current.kcal,
        to: next.kcal,
      });
    }
    if (current.protein !== next.protein) {
      await recordEvent("target.changed", {
        module: "nourish",
        key: "protein",
        from: current.protein,
        to: next.protein,
      });
    }

    return next;
  });
}
