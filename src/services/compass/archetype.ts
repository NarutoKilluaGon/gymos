import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import type { CompassDataContext } from "./types";

export type TrainingArchetypeId =
  | "calibrating"
  | "steadyBuilder"
  | "tinkerer"
  | "volumeDriven"
  | "weekendWarrior"
  | "recoveryFirst";

export type TrainingArchetype = {
  id: TrainingArchetypeId;
  label: string;
  summary: string;
  /** Transparent scores behind the classification (all 0..100). */
  scores: {
    consistency: number;
    planStability: number;
    sleepRegularity: number;
    weekendSkew: number;
  };
  sampleSessions: number;
};

/**
 * Deterministic, transparent habit archetype computed strictly from local logs.
 * Zero ML, zero opaque black-box scoring.
 */
export function computeTrainingArchetype(ctx: CompassDataContext): TrainingArchetype {
  const cutoff = addDaysToKey(ctx.today, -30);
  const recentSessions = ctx.sessions.filter(
    (s) => Boolean(s.endedAt) && s.date && s.date >= cutoff,
  );

  if (recentSessions.length < 4) {
    return {
      id: "calibrating",
      label: "Still calibrating",
      summary: "Log at least 4 workouts over 30 days to surface your training pattern.",
      scores: {
        consistency: Math.min(100, recentSessions.length * 25),
        planStability: 100,
        sleepRegularity: 0,
        weekendSkew: 0,
      },
      sampleSessions: recentSessions.length,
    };
  }

  const consistency = Math.min(100, Math.round((recentSessions.length / 16) * 100));

  const churnChanges = ctx.events.filter((ev) => {
    if (
      ev.type !== "plan.created" &&
      ev.type !== "plan.activated" &&
      ev.type !== "plan.day.edited" &&
      ev.type !== "target.changed"
    ) {
      return false;
    }
    const day = dateKeyFromTimestamp(ev.timestamp);
    return Boolean(day && day >= cutoff && day <= ctx.today);
  }).length;
  const planStability = Math.max(0, Math.min(100, 100 - churnChanges * 15));

  const weekendSessions = recentSessions.filter((s) => {
    const dow = new Date(`${s.date!}T12:00:00`).getDay();
    return dow === 0 || dow === 6;
  }).length;
  const weekendSkew = Math.round((weekendSessions / recentSessions.length) * 100);

  const sleepHours: number[] = [];
  for (const [dateKey, activity] of Object.entries(ctx.dailyActivities)) {
    if (dateKey < cutoff || dateKey > ctx.today) continue;
    for (const entry of activity.sleep ?? []) {
      if (!entry.endedAt) continue;
      const hrs =
        (new Date(entry.endedAt).getTime() - new Date(entry.startedAt).getTime()) /
        3_600_000;
      if (hrs > 0 && hrs < 16) sleepHours.push(hrs);
    }
  }
  const avgSleep =
    sleepHours.length > 0 ? sleepHours.reduce((a, b) => a + b, 0) / sleepHours.length : 0;
  const sleepRegularity =
    sleepHours.length >= 5
      ? Math.max(0, Math.min(100, Math.round((avgSleep / 8) * 100)))
      : 0;

  const scores = { consistency, planStability, sleepRegularity, weekendSkew };

  if (planStability < 50) {
    return {
      id: "tinkerer",
      label: "Frequent tinkerer",
      summary: "You adjust plans and targets often; locking one block for 4 weeks makes progress easier to read.",
      scores,
      sampleSessions: recentSessions.length,
    };
  }

  if (weekendSkew >= 50) {
    return {
      id: "weekendWarrior",
      label: "Weekend-focused",
      summary: "Half or more of your sessions land on weekends; steady protein on weekdays supports recovery.",
      scores,
      sampleSessions: recentSessions.length,
    };
  }

  if (sleepRegularity >= 88 && consistency >= 60) {
    return {
      id: "recoveryFirst",
      label: "Recovery-first",
      summary: "Strong sleep paired with steady sessions — your recovery habits match your training output.",
      scores,
      sampleSessions: recentSessions.length,
    };
  }

  if (consistency >= 75 && planStability >= 70) {
    return {
      id: "steadyBuilder",
      label: "Steady builder",
      summary: "Consistent cadence and a stable plan — the ideal base for progressive overload.",
      scores,
      sampleSessions: recentSessions.length,
    };
  }

  return {
    id: "volumeDriven",
    label: "Adaptive trainer",
    summary: "Balanced training rhythm with room to sharpen consistency over the next 4 weeks.",
    scores,
    sampleSessions: recentSessions.length,
  };
}
