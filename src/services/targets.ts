import { activePlan } from "@/services/forge/settings";
import { appendEvent, getEvents } from "@/storage/events";
import {
  findRunningExperimentForTarget,
  getExperiments,
} from "@/storage/repositories/experiments";
import { getForgeSettings } from "@/storage/repositories/forge-settings";
import { getNourishSettings, saveNourishSettings } from "@/storage/repositories/nourish-settings";
import {
  getSleepTargetHours,
  getStepTarget,
  getWaterTargetMl,
  setSleepTargetHours,
  setStepTarget,
  setWaterTargetMl,
} from "@/storage/repositories/preferences";
import type { Experiment, ExperimentTargetKey, TargetItem, TargetKey } from "@/types/experiments";
import type { AppEvent } from "@/types/events";
import { getTodayKey } from "@/utils/date";

function plannedTrainingDaysFromSettings(settings: Awaited<ReturnType<typeof getForgeSettings>>): number {
  const plan = activePlan(settings);
  if (!plan?.days) return 0;
  return plan.days.filter((d) => Array.isArray(d.exercises) && d.exercises.length > 0).length;
}

function resolveWithExperiment(
  key: TargetKey,
  storedValue: number,
  experiments: readonly Experiment[],
  date: string,
): { value: number; source: "you" | "auto" | "experiment"; experimentId?: string; pausedValue?: number } {
  if (key === "calories") {
    return { value: storedValue, source: "auto" };
  }
  const running = findRunningExperimentForTarget(
    experiments,
    key as ExperimentTargetKey,
    date,
  );
  if (running && typeof running.to === "number" && Number.isFinite(running.to)) {
    return {
      value: running.to,
      source: "experiment",
      experimentId: running.id,
      pausedValue: storedValue,
    };
  }
  return { value: storedValue, source: "you" };
}

/**
 * Pure helper to resolve a single target against running experiments.
 * Never mutates stored targets.
 */
export function resolveEffectiveTargetValue(
  key: TargetKey,
  storedValue: number,
  experiments: readonly Experiment[],
  date: string,
): { value: number; source: "you" | "auto" | "experiment"; experimentId?: string; pausedValue?: number } {
  return resolveWithExperiment(key, storedValue, experiments, date);
}

/**
 * Unified flat Targets list used by Compass, Home, and Nourish.
 * Never shows "Forge targets" or "Nourish targets" headers — only a module colour dot.
 */
export async function getTargets(date: string = getTodayKey()): Promise<TargetItem[]> {
  const [forge, nourish, steps, waterMl, sleepHours, experiments] = await Promise.all([
    getForgeSettings(),
    getNourishSettings(),
    getStepTarget(),
    getWaterTargetMl(),
    getSleepTargetHours(),
    getExperiments(),
  ]);

  const trainingDays = plannedTrainingDaysFromSettings(forge);
  const waterL = Number((waterMl / 1000).toFixed(1));

  const defs: {
    key: TargetKey;
    label: string;
    moduleDot: TargetItem["moduleDot"];
    stored: number;
    unit: string;
  }[] = [
    { key: "trainingDays", label: "Training days", moduleDot: "ember", stored: trainingDays, unit: "days/wk" },
    { key: "calories", label: "Calories", moduleDot: "sage", stored: nourish.kcal, unit: "kcal" },
    { key: "protein", label: "Protein", moduleDot: "sage", stored: nourish.protein, unit: "g" },
    { key: "steps", label: "Steps", moduleDot: "periwinkle", stored: steps, unit: "steps" },
    { key: "water", label: "Water", moduleDot: "cyan", stored: waterL, unit: "L" },
    { key: "sleep", label: "Sleep", moduleDot: "orchid", stored: sleepHours, unit: "h" },
  ];

  return defs.map((d) => {
    const resolved = resolveWithExperiment(d.key, d.stored, experiments, date);
    return {
      key: d.key,
      label: d.label,
      moduleDot: d.moduleDot,
      value: resolved.value,
      unit: d.unit,
      source: resolved.source,
      ...(resolved.experimentId ? { experimentId: resolved.experimentId } : {}),
      ...(resolved.pausedValue !== undefined ? { pausedValue: resolved.pausedValue } : {}),
    };
  });
}

export async function getEffectiveTarget(
  key: TargetKey,
  date: string = getTodayKey(),
): Promise<TargetItem> {
  const list = await getTargets(date);
  return list.find((t) => t.key === key)!;
}

/** Update the stored target value (used by Target detail Edit and experiment Adopt). */
export async function updateTargetValue(key: TargetKey, newValue: number): Promise<void> {
  if (!Number.isFinite(newValue) || newValue <= 0) return;
  if (key === "protein") {
    const current = await getNourishSettings();
    const rounded = Math.round(newValue);
    if (current.protein !== rounded) {
      await saveNourishSettings({ ...current, protein: rounded });
      await appendEvent("target.changed", {
        module: "nourish",
        key: "protein",
        from: current.protein,
        to: rounded,
      });
    }
    return;
  }
  if (key === "calories") {
    const current = await getNourishSettings();
    const rounded = Math.round(newValue);
    if (current.kcal !== rounded) {
      await saveNourishSettings({ ...current, kcal: rounded });
      await appendEvent("target.changed", {
        module: "nourish",
        key: "calories",
        from: current.kcal,
        to: rounded,
      });
    }
    return;
  }
  if (key === "steps") {
    await setStepTarget(newValue);
    return;
  }
  if (key === "water") {
    // Accepts litres (<= 15) or ml
    const ml = newValue <= 15 ? Math.round(newValue * 1000) : Math.round(newValue);
    await setWaterTargetMl(ml);
    return;
  }
  if (key === "sleep") {
    await setSleepTargetHours(newValue);
    return;
  }
  // trainingDays is derived from the active plan; log event for history consistency
  await appendEvent("target.changed", {
    module: "forge",
    key: "trainingDays",
    from: null,
    to: Math.round(newValue),
  });
}

const EVENT_KEYS_BY_TARGET: Record<TargetKey, string[]> = {
  trainingDays: ["trainingDays"],
  calories: ["calories", "kcal"],
  protein: ["protein"],
  steps: ["steps"],
  water: ["water", "waterMl"],
  sleep: ["sleepHours", "sleep"],
};

export async function getTargetHistory(
  key: TargetKey,
): Promise<{ timestamp: string; from: unknown; to: unknown }[]> {
  const events = await getEvents();
  const matches = EVENT_KEYS_BY_TARGET[key];
  return events
    .filter(
      (ev): ev is AppEvent<"target.changed"> =>
        ev.type === "target.changed" &&
        matches.includes((ev.payload as { key: string }).key),
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .map((ev) => ({
      timestamp: ev.timestamp,
      from: ev.payload.from,
      to: ev.payload.to,
    }));
}
