import { EXPERIMENTS_STORAGE_KEY } from "@/storage/constants";
import { appendEvent } from "@/storage/events";
import { getStorage, setStorage } from "@/storage/storage";
import type {
  Experiment,
  ExperimentResolution,
  ExperimentStatus,
  ExperimentTargetKey,
  ExperimentVerdict,
  MeasureKey,
} from "@/types/experiments";
import { createId } from "@/utils/id";

const TARGET_KEYS: readonly ExperimentTargetKey[] = [
  "protein",
  "steps",
  "water",
  "sleep",
  "trainingDays",
  "supplement",
];

const STATUSES: readonly ExperimentStatus[] = ["running", "finished", "cancelled"];
const RESOLUTIONS: readonly ExperimentResolution[] = ["adopted", "reverted", "rerun"];
const VERDICTS: readonly ExperimentVerdict[] = [
  "supported",
  "supported-little",
  "not-supported",
  "no-clear-change",
  "too-early",
];
const MEASURES: readonly MeasureKey[] = [
  "sessionVolume",
  "strength1rm",
  "waist",
  "weight",
  "sleepDuration",
  "mood",
  "energy",
  "proteinIntake",
  "steps",
  "waterIntake",
];

export function normalizeExperiment(raw: unknown): Experiment | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  if (typeof r.targetKey !== "string" || !TARGET_KEYS.includes(r.targetKey as ExperimentTargetKey)) {
    return null;
  }
  if (typeof r.from !== "number" && typeof r.from !== "string") return null;
  if (typeof r.to !== "number" && typeof r.to !== "string") return null;
  if (typeof r.startedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.startedOn)) return null;
  if (typeof r.plannedDays !== "number" || !Number.isFinite(r.plannedDays) || r.plannedDays < 1) {
    return null;
  }
  const status = STATUSES.includes(r.status as ExperimentStatus)
    ? (r.status as ExperimentStatus)
    : "running";
  const watch = Array.isArray(r.watch)
    ? r.watch.filter((m): m is MeasureKey => typeof m === "string" && MEASURES.includes(m as MeasureKey))
    : [];

  return {
    id: r.id,
    targetKey: r.targetKey as ExperimentTargetKey,
    ...(typeof r.supplementId === "string" ? { supplementId: r.supplementId } : {}),
    from: r.from,
    to: r.to,
    startedOn: r.startedOn,
    plannedDays: Math.round(r.plannedDays),
    ...(typeof r.endedOn === "string" ? { endedOn: r.endedOn } : {}),
    status,
    watch,
    ...(typeof r.hypothesis === "string" && r.hypothesis.trim()
      ? { hypothesis: r.hypothesis.trim() }
      : {}),
    ...(typeof r.verdict === "string" && VERDICTS.includes(r.verdict as ExperimentVerdict)
      ? { verdict: r.verdict as ExperimentVerdict }
      : {}),
    ...(typeof r.resolution === "string" && RESOLUTIONS.includes(r.resolution as ExperimentResolution)
      ? { resolution: r.resolution as ExperimentResolution }
      : {}),
  };
}

export async function getExperiments(): Promise<Experiment[]> {
  const raw = await getStorage<unknown>(EXPERIMENTS_STORAGE_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeExperiment)
    .filter((item): item is Experiment => item !== null);
}

export async function getRunningExperiments(): Promise<Experiment[]> {
  const all = await getExperiments();
  return all.filter((e) => e.status === "running");
}

export function findRunningExperimentForTarget(
  experiments: readonly Experiment[],
  targetKey: ExperimentTargetKey,
  date?: string,
  supplementId?: string,
): Experiment | null {
  return (
    experiments.find((e) => {
      if (e.status !== "running") return false;
      if (e.targetKey !== targetKey) return false;
      if (targetKey === "supplement" && supplementId && e.supplementId !== supplementId) {
        return false;
      }
      if (date && date < e.startedOn) return false;
      return true;
    }) ?? null
  );
}

export async function startExperiment(input: {
  targetKey: ExperimentTargetKey;
  supplementId?: string;
  from: number | string;
  to: number | string;
  startedOn: string;
  plannedDays: number;
  watch: MeasureKey[];
  hypothesis?: string;
}): Promise<{ experiment: Experiment; overlapWarning?: string }> {
  const existing = await getExperiments();
  const conflict = findRunningExperimentForTarget(
    existing,
    input.targetKey,
    undefined,
    input.supplementId,
  );
  if (conflict) {
    throw new Error("An experiment is already running for this target.");
  }

  const overlap = existing.some(
    (e) =>
      e.status === "running" &&
      e.watch.some((w) => input.watch.includes(w)),
  );

  const experiment: Experiment = {
    id: createId(),
    targetKey: input.targetKey,
    ...(input.supplementId ? { supplementId: input.supplementId } : {}),
    from: input.from,
    to: input.to,
    startedOn: input.startedOn,
    plannedDays: Math.round(input.plannedDays),
    status: "running",
    watch: input.watch.slice(0, 2),
    ...(input.hypothesis?.trim() ? { hypothesis: input.hypothesis.trim() } : {}),
  };

  await setStorage(EXPERIMENTS_STORAGE_KEY, [experiment, ...existing]);
  await appendEvent("experiment.started", {
    experimentId: experiment.id,
    targetKey: experiment.targetKey,
    from: experiment.from,
    to: experiment.to,
    plannedDays: experiment.plannedDays,
    watch: experiment.watch,
  });

  return {
    experiment,
    ...(overlap ? { overlapWarning: "These two will be hard to tell apart" } : {}),
  };
}

export async function finishExperiment(
  id: string,
  endedOn: string,
  verdict: ExperimentVerdict,
): Promise<Experiment | null> {
  const all = await getExperiments();
  let updated: Experiment | null = null;
  const next = all.map((e) => {
    if (e.id !== id) return e;
    updated = { ...e, status: "finished", endedOn, verdict };
    return updated;
  });
  if (!updated) return null;
  await setStorage(EXPERIMENTS_STORAGE_KEY, next);
  await appendEvent("experiment.finished", {
    experimentId: id,
    targetKey: (updated as Experiment).targetKey,
    verdict,
  });
  return updated;
}

export async function cancelExperiment(id: string, endedOn: string): Promise<Experiment | null> {
  const all = await getExperiments();
  let updated: Experiment | null = null;
  const next = all.map((e) => {
    if (e.id !== id) return e;
    updated = { ...e, status: "cancelled", endedOn };
    return updated;
  });
  if (!updated) return null;
  await setStorage(EXPERIMENTS_STORAGE_KEY, next);
  await appendEvent("experiment.cancelled", {
    experimentId: id,
    targetKey: (updated as Experiment).targetKey,
  });
  return updated;
}

export async function resolveExperiment(
  id: string,
  resolution: ExperimentResolution,
): Promise<Experiment | null> {
  const all = await getExperiments();
  let updated: Experiment | null = null;
  const next = all.map((e) => {
    if (e.id !== id) return e;
    updated = { ...e, resolution };
    return updated;
  });
  if (!updated) return null;
  await setStorage(EXPERIMENTS_STORAGE_KEY, next);
  await appendEvent("experiment.resolved", {
    experimentId: id,
    targetKey: (updated as Experiment).targetKey,
    resolution,
  });
  return updated;
}
