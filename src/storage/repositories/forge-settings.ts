import { recordEvent } from "@/storage/events";
import { createMutex } from "@/storage/mutex";
import { getStorage, setStorage } from "@/storage/storage";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/data/exercises";
import { buildCatalog } from "@/services/forge/catalog";
import { planFromRoutines } from "@/services/forge/plan";
import {
  DEFAULT_FORGE_SETTINGS,
  normalizeForgeSettings,
} from "@/services/forge/settings";
import { getRoutines } from "@/storage/repositories/routines";
import type { CustomExercise, ForgeSettings } from "@/types/forge";
import { createId } from "@/utils/id";

const SETTINGS_KEY = "@gymos/forge-settings";
const CUSTOM_KEY = "@gymos/custom-exercises";

const settingsMutex = createMutex();
const customMutex = createMutex();

async function readUnlocked(): Promise<ForgeSettings> {
  const stored = await getStorage<unknown>(SETTINGS_KEY);
  const settings =
    stored === null
      ? { ...DEFAULT_FORGE_SETTINGS }
      : normalizeForgeSettings(stored);

  if (settings.routinesImported) return settings;

  // First open after the switch: turn the old routines into a plan once.
  // The routines themselves are never modified.
  let routines: Awaited<ReturnType<typeof getRoutines>>;

  try {
    routines = await getRoutines();
  } catch {
    // A failed read is not "no routines": leave the import undone (and
    // nothing written) so the next read tries again.
    return settings;
  }

  const custom = await readCustom();
  const plan = planFromRoutines(routines, buildCatalog(custom));
  const next: ForgeSettings = {
    ...settings,
    routinesImported: true,
    ...(plan && settings.plans.length === 0
      ? { plans: [plan], activePlanId: plan.id }
      : {}),
  };

  await setStorage(SETTINGS_KEY, next);

  return next;
}

export function getForgeSettings(): Promise<ForgeSettings> {
  return settingsMutex.runExclusive(readUnlocked);
}

/** Apply a change atomically (read → change → normalize → write). */
export function updateForgeSettings(
  change: (current: ForgeSettings) => ForgeSettings,
): Promise<ForgeSettings> {
  return settingsMutex.runExclusive(async () => {
    const current = await readUnlocked();
    const next = normalizeForgeSettings(change(current));

    await setStorage(SETTINGS_KEY, next);

    // 1. plan.created: new plans in next.plans not in current.plans
    for (const plan of next.plans) {
      if (!current.plans.some((p) => p.id === plan.id)) {
        await recordEvent("plan.created", {
          planId: plan.id,
          name: plan.name,
          dayCount: plan.days.length,
        });
      }
    }

    // 2. plan.archived: plans in current.plans not in next.plans
    for (const plan of current.plans) {
      if (!next.plans.some((p) => p.id === plan.id)) {
        await recordEvent("plan.archived", {
          planId: plan.id,
          name: plan.name,
        });
      }
    }

    // 3. plan.activated: activePlanId changed
    if (next.activePlanId !== current.activePlanId && next.activePlanId) {
      const activePlan = next.plans.find((p) => p.id === next.activePlanId);
      if (activePlan) {
        await recordEvent("plan.activated", {
          planId: activePlan.id,
          name: activePlan.name,
        });
      }
    }

    // 4. deload.toggled: deload changed
    const currentActive = current.plans.find((p) => p.id === current.activePlanId);
    const nextActive = next.plans.find((p) => p.id === next.activePlanId);
    if (currentActive && nextActive && Boolean(currentActive.deload) !== Boolean(nextActive.deload)) {
      await recordEvent("deload.toggled", {
        active: Boolean(nextActive.deload),
      });
    }

    // 5. plan.day.edited: day modified or added in active plan (or any plan)
    for (const nextPlan of next.plans) {
      const currPlan = current.plans.find((p) => p.id === nextPlan.id);
      if (currPlan) {
        for (const nextDay of nextPlan.days) {
          const currDay = currPlan.days.find((d) => d.id === nextDay.id);
          if (!currDay || JSON.stringify(currDay) !== JSON.stringify(nextDay)) {
            await recordEvent("plan.day.edited", {
              planId: nextPlan.id,
              dayId: nextDay.id,
              name: nextDay.name,
            });
          }
        }
      }
    }

    return next;
  });
}

async function readCustom(): Promise<CustomExercise[]> {
  const stored = await getStorage<unknown>(CUSTOM_KEY);

  if (!Array.isArray(stored)) return [];

  return stored.filter(
    (entry): entry is CustomExercise =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as CustomExercise).id === "string" &&
      typeof (entry as CustomExercise).name === "string" &&
      MUSCLE_GROUPS.includes((entry as CustomExercise).muscleGroup),
  );
}

export function getCustomExercises(): Promise<CustomExercise[]> {
  return customMutex.runExclusive(readCustom);
}

export function addCustomExercise(
  name: string,
  muscleGroup: MuscleGroup,
  bodyweight: boolean,
  extra?: {
    loadType?: CustomExercise["loadType"];
    primaryMuscles?: string[];
  },
): Promise<CustomExercise | null> {
  const clean = name.trim();

  if (!clean) return Promise.resolve(null);

  return customMutex.runExclusive(async () => {
    const all = await readCustom();
    const existing = all.find(
      (entry) => entry.name.toLowerCase() === clean.toLowerCase(),
    );

    if (existing) return existing;

    const isBw = extra?.loadType === "bodyweight" || extra?.loadType === "assisted" || bodyweight;
    const created: CustomExercise = {
      id: `custom-${createId()}`,
      name: clean,
      muscleGroup,
      bodyweight: isBw,
      ...(extra?.loadType ? { loadType: extra.loadType } : {}),
      ...(extra?.primaryMuscles && extra.primaryMuscles.length > 0
        ? { primaryMuscles: extra.primaryMuscles }
        : {}),
    };

    await setStorage(CUSTOM_KEY, [...all, created]);

    return created;
  });
}

export function deleteCustomExercise(id: string): Promise<void> {
  return customMutex.runExclusive(async () => {
    const all = await readCustom();

    await setStorage(
      CUSTOM_KEY,
      all.filter((entry) => entry.id !== id),
    );
  });
}

export function renameCustomExercise(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return Promise.resolve();

  return customMutex.runExclusive(async () => {
    const all = await readCustom();

    await setStorage(
      CUSTOM_KEY,
      all.map((entry) => (entry.id === id ? { ...entry, name: trimmed } : entry)),
    );
  });
}

export function archiveCustomExercise(id: string): Promise<void> {
  return customMutex.runExclusive(async () => {
    const all = await readCustom();
    await setStorage(
      CUSTOM_KEY,
      all.map((entry) => (entry.id === id ? { ...entry, archived: true } : entry)),
    );
  });
}

export function restoreCustomExercise(id: string): Promise<void> {
  return customMutex.runExclusive(async () => {
    const all = await readCustom();
    await setStorage(
      CUSTOM_KEY,
      all.map((entry) => (entry.id === id ? { ...entry, archived: false } : entry)),
    );
  });
}
