import type { MuscleGroup } from "@/data/exercises";

export type PhaseDomain = "forge" | "nourish";
export type PhaseStatus = "active" | "completed" | "endedEarly";

export type ForgePhaseKind =
  | "muscleFocus"
  | "strength"
  | "volume"
  | "consistency"
  | "deload";

export type NourishPhaseKind =
  | "cut"
  | "leanBulk"
  | "maintain"
  | "miniCut"
  | "refeed";

export type BasePhase = {
  id: string;
  domain: PhaseDomain;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: PhaseStatus;
  notes?: string;
  createdAt: string;
  endedAt?: string;
};

export type ForgeTargetPhase = BasePhase & {
  domain: "forge";
  kind: ForgePhaseKind;
  /** 1–2 muscles prioritized during this block (e.g. ["Chest", "Shoulders"]). */
  priorityMuscles?: MuscleGroup[];
  /** Target weekly working sets per priority muscle. */
  weeklySetTarget?: number;
  /** Optional target sessions per week. */
  sessionsPerWeek?: number;
  /** Optional strength milestone (e.g. Bench e1RM 85 kg). */
  targetLift?: {
    exerciseId: string;
    exerciseName: string;
    targetE1rmKg: number;
  };
  /** Optional dedicated plan created/selected for this block duration. */
  planId?: string;
  /** Default plan to fall back to when this block ends or is cancelled. */
  defaultPlanId?: string;
};

export type NourishTargetPhase = BasePhase & {
  domain: "nourish";
  kind: NourishPhaseKind;
  /** Goal-adjusted daily calorie target for this phase. */
  targetKcal: number;
  /** Daily protein floor in grams. */
  proteinFloorG: number;
  /** Target rate in kg/week (negative for cut, positive for bulk, 0 maintain). */
  weeklyRateKg: number;
  /** Optional estimated maintenance baseline when this phase started. */
  maintenanceBaselineKcal?: number;
};

export type TargetPhase = ForgeTargetPhase | NourishTargetPhase;
