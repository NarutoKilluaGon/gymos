import { appendEvent } from "@/storage/events";
import { getStorage, setStorage } from "@/storage/storage";
import type {
  ForgeTargetPhase,
  NourishTargetPhase,
  PhaseDomain,
  PhaseStatus,
  TargetPhase,
} from "@/types/phases";
import { createId } from "@/utils/id";

const PHASES_KEY = "gymos.target-phases.v1";

export async function getAllPhases(): Promise<TargetPhase[]> {
  const raw = await getStorage<TargetPhase[]>(PHASES_KEY);
  return Array.isArray(raw) ? raw : [];
}

export async function getActivePhase(
  domain: PhaseDomain,
): Promise<TargetPhase | null> {
  const all = await getAllPhases();
  return all.find((p) => p.domain === domain && p.status === "active") ?? null;
}

export async function createForgePhase(
  input: Omit<ForgeTargetPhase, "id" | "domain" | "status" | "createdAt">,
): Promise<ForgeTargetPhase> {
  const all = await getAllPhases();
  const now = new Date().toISOString();

  // Close any previously active Forge phase cleanly as endedEarly.
  const next: TargetPhase[] = all.map((p) =>
    p.domain === "forge" && p.status === "active"
      ? { ...p, status: "endedEarly" as const, endedAt: now }
      : p,
  );

  const created: ForgeTargetPhase = {
    ...input,
    id: createId(),
    domain: "forge",
    status: "active",
    createdAt: now,
  };

  next.push(created);
  await setStorage(PHASES_KEY, next);
  await appendEvent("phase.created", {
    phaseId: created.id,
    domain: "forge",
    title: created.title,
    startDate: created.startDate,
    endDate: created.endDate,
  });
  return created;
}

export async function createNourishPhase(
  input: Omit<NourishTargetPhase, "id" | "domain" | "status" | "createdAt">,
): Promise<NourishTargetPhase> {
  const all = await getAllPhases();
  const now = new Date().toISOString();

  // Close any previously active Nourish phase cleanly as endedEarly.
  const next: TargetPhase[] = all.map((p) =>
    p.domain === "nourish" && p.status === "active"
      ? { ...p, status: "endedEarly" as const, endedAt: now }
      : p,
  );

  const created: NourishTargetPhase = {
    ...input,
    id: createId(),
    domain: "nourish",
    status: "active",
    createdAt: now,
  };

  next.push(created);
  await setStorage(PHASES_KEY, next);
  await appendEvent("phase.created", {
    phaseId: created.id,
    domain: "nourish",
    title: created.title,
    startDate: created.startDate,
    endDate: created.endDate,
  });
  return created;
}

export async function linkPlanToForgePhase(
  phaseId: string,
  planId: string,
): Promise<TargetPhase | null> {
  const all = await getAllPhases();
  let updated: TargetPhase | null = null;

  const next = all.map((p) => {
    if (p.id !== phaseId || p.domain !== "forge") return p;
    updated = { ...p, planId };
    return updated;
  });

  if (updated) {
    await setStorage(PHASES_KEY, next);
  }
  return updated;
}

export async function endPhase(
  id: string,
  status: Exclude<PhaseStatus, "active"> = "completed",
): Promise<TargetPhase | null> {
  const all = await getAllPhases();
  let updated: TargetPhase | null = null;
  const now = new Date().toISOString();

  const next = all.map((p) => {
    if (p.id !== id) return p;
    updated = { ...p, status, endedAt: now };
    return updated;
  });

  if (updated) {
    await setStorage(PHASES_KEY, next);
    const ended = updated as TargetPhase;
    await appendEvent("phase.ended", {
      phaseId: ended.id,
      domain: ended.domain,
      status,
    });
  }
  return updated;
}

/** Progress helper: elapsed fraction (0..1) and current week / total weeks. */
export function phaseProgress(
  phase: Pick<TargetPhase, "startDate" | "endDate">,
  todayKey: string,
): {
  elapsedDays: number;
  totalDays: number;
  elapsedPct: number;
  currentWeek: number;
  totalWeeks: number;
} {
  const start = new Date(`${phase.startDate}T00:00:00`).getTime();
  const end = new Date(`${phase.endDate}T00:00:00`).getTime();
  const today = new Date(`${todayKey}T00:00:00`).getTime();

  const totalDays = Math.max(1, Math.round((end - start) / 86_400_000));
  const rawElapsed = Math.round((today - start) / 86_400_000);
  const elapsedDays = Math.max(0, Math.min(totalDays, rawElapsed));
  const elapsedPct = Math.round((elapsedDays / totalDays) * 100);
  const totalWeeks = Math.max(1, Math.ceil(totalDays / 7));
  const currentWeek = Math.min(totalWeeks, Math.floor(elapsedDays / 7) + 1);

  return { elapsedDays, totalDays, elapsedPct, currentWeek, totalWeeks };
}
