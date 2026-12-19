import type { EventType, AppEvent } from "@/types/events";
import type { DailyActivity, Measurement, NorthStar, ProgressPhoto, WorkoutSession } from "@/types/gymos";
import type { Plan } from "@/types/forge";
import type { Supplement } from "@/storage/repositories/supplements";

export type FindingModule =
  | "forge"
  | "nourish"
  | "body"
  | "sleep"
  | "move"
  | "supplements";

export type Finding = {
  id: string; // `${ruleId}:${subject ?? ""}:${windowEnd}`
  ruleId: string;
  subject?: string; // exerciseId, supplementId, muscle...
  module: FindingModule;
  sentence: string; // <= 120 chars, no causal words, no shaming
  evidence: string; // must contain n and window, e.g. "n = 6 sessions, last 28 days"
  importance: number; // 0..1 (rule-defined)
  confidence: number; // 0..1 (from sample size)
  window: { from: string; to: string };
  action?: { label: string; route: string };
};

export type CompassPeriod = "7d" | "30d" | "90d" | "all";

export type CompassMetricDiff = {
  value: number;
  formatted: string;
  diffText: string;
  rawDiff?: number;
  /** Observations behind the value, when a section gate depends on it. */
  n?: number;
};

export type CompassPeriodStats = {
  sessions: CompassMetricDiff;
  volume: CompassMetricDiff;
  timeInGym: CompassMetricDiff;
  avgSessionLength: CompassMetricDiff;
  avgProtein: CompassMetricDiff;
  avgSleep: CompassMetricDiff;
  avgSteps: CompassMetricDiff;
  daysOnTarget: CompassMetricDiff;
  calorieAdherence: CompassMetricDiff;
};

export type ChangeMarker = {
  id: string;
  date: string;
  timestamp: string;
  eventType: EventType;
  title: string;
  summary: string;
};

export type EraMetric = {
  key: string;
  label: string;
  unit: string;
  module: FindingModule;
  beforeAvg: number | null;
  beforeN: number;
  afterAvg: number | null;
  afterN: number;
  diffPct: number | null;
  isGateMet: boolean;
};

export type EraComparison = {
  marker: ChangeMarker;
  windowDays: number;
  beforeWindow: { from: string; to: string };
  afterWindow: { from: string; to: string };
  metrics: EraMetric[];
};

export type CompassDataContext = {
  today: string;
  sessions: WorkoutSession[];
  dailyActivities: Record<string, DailyActivity>;
  events: AppEvent<any>[];
  measurements: Measurement[];
  photos: ProgressPhoto[];
  supplements: Supplement[];
  steps: Record<string, number>;
  activePlan?: Plan | null;
  northStar?: NorthStar | null;
  calorieTarget: number;
  proteinTarget: number;
  weightUnit: "kg" | "lb";
  lengthUnit: "in" | "cm";
  restTargetSeconds: number;
};

export type CompassRule = (ctx: CompassDataContext) => Finding | null;

export type CompassStateRecord = {
  shownAt: Record<string, string>; // findingKey -> ISO string
  dismissedAt: Record<string, string>; // findingKey -> ISO string
};
