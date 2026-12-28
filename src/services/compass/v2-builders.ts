import { buildDataTrustLine, validSessions } from "@/services/forge/hygiene";
import { fromKg, sessionVolumeKg } from "@/services/forge/load";
import { compareMeasurements, measurementValueIn } from "@/services/measurement-values";
import type { AppEvent } from "@/types/events";
import type {
  DailyMoodCheckIn,
  ExperimentTargetKey,
  MeasureKey,
  StartSnapshot,
  TargetItem,
} from "@/types/experiments";
import type { JournalEntry, NorthStar, ProgressPhoto, WorkoutSession } from "@/types/gymos";
import { addDaysToKey, dateKeyFromTimestamp } from "@/utils/date";
import type { CompassDataContext } from "./types";

export type ColdStartPhase = "building" | "early" | "full";

export function selectColdStartState(daysSinceFirstLog: number): {
  phase: ColdStartPhase;
  dayNumber: number;
  progressRatio: number;
} {
  const safeDay = Math.max(1, Math.floor(daysSinceFirstLog) + 1);
  if (safeDay <= 6) {
    return { phase: "building", dayNumber: safeDay, progressRatio: Math.min(1, safeDay / 14) };
  }
  if (safeDay <= 13) {
    return { phase: "early", dayNumber: safeDay, progressRatio: Math.min(1, safeDay / 14) };
  }
  return { phase: "full", dayNumber: safeDay, progressRatio: 1 };
}

export function daysSinceFirstActivity(ctx: CompassDataContext): number {
  let oldest = ctx.today;
  let found = false;
  const consider = (d?: string | null) => {
    if (!d || d.length < 10) return;
    const key = d.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key > ctx.today) return;
    if (!found || key < oldest) {
      oldest = key;
      found = true;
    }
  };
  for (const s of ctx.sessions) consider(s.date ?? s.startedAt);
  for (const d of Object.keys(ctx.dailyActivities)) {
    const act = ctx.dailyActivities[d];
    if (act && ((act.meals?.length ?? 0) > 0 || (act.sleep?.length ?? 0) > 0 || (act.water?.length ?? 0) > 0)) {
      consider(d);
    }
  }
  for (const d of Object.keys(ctx.steps)) if ((ctx.steps[d] ?? 0) > 0) consider(d);
  for (const m of ctx.measurements) consider(m.date ?? m.timestamp);
  if (!found) return 0;
  return Math.max(
    0,
    Math.round(
      (new Date(`${ctx.today}T12:00:00`).getTime() - new Date(`${oldest}T12:00:00`).getTime()) /
        86_400_000,
    ),
  );
}

export type TrajectoryProjection = {
  canProject: boolean;
  reason?: string;
  fastSlopePerWeek?: number;
  slowSlopePerWeek?: number;
  fastEtaDays?: number | null;
  slowEtaDays?: number | null;
};

/**
 * Projected fast/slow pace range ONLY when >= 4 points span >= 21 days.
 */
export function buildTrajectoryProjection(
  points: readonly { date: string; value: number }[],
  targetValue: number | undefined,
  metricLabel: string,
): TrajectoryProjection {
  if (points.length < 4) {
    const need = 4 - points.length;
    return {
      canProject: false,
      reason: `Needs ${need} more ${metricLabel} ${need === 1 ? "measurement" : "measurements"} to estimate pace.`,
    };
  }
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const spanDays = Math.round(
    (new Date(`${last.date}T12:00:00`).getTime() - new Date(`${first.date}T12:00:00`).getTime()) /
      86_400_000,
  );
  if (spanDays < 21) {
    const moreDays = 21 - spanDays;
    return {
      canProject: false,
      reason: `Needs ${moreDays} more ${moreDays === 1 ? "day" : "days"} of ${metricLabel} readings to estimate pace.`,
    };
  }

  const recent = sorted.slice(-8);
  const slopes: number[] = [];
  for (let i = 1; i < recent.length; i++) {
    const a = recent[i - 1]!;
    const b = recent[i]!;
    const dt = Math.max(
      1,
      (new Date(`${b.date}T12:00:00`).getTime() - new Date(`${a.date}T12:00:00`).getTime()) /
        86_400_000,
    );
    slopes.push(((b.value - a.value) / dt) * 7);
  }
  const overall = ((last.value - first.value) / spanDays) * 7;
  const meanSlope = slopes.reduce((s, v) => s + v, 0) / Math.max(1, slopes.length);
  const fast = Math.abs(meanSlope) >= Math.abs(overall) ? meanSlope : overall;
  const slow = (fast + overall) / 2;

  const etaFor = (slopePerWeek: number): number | null => {
    if (targetValue === undefined || Math.abs(slopePerWeek) < 0.01) return null;
    const rem = targetValue - last.value;
    if (Math.sign(rem) !== Math.sign(slopePerWeek)) return null;
    return Math.max(1, Math.round((rem / slopePerWeek) * 7));
  };

  return {
    canProject: true,
    fastSlopePerWeek: Number(fast.toFixed(2)),
    slowSlopePerWeek: Number(slow.toFixed(2)),
    fastEtaDays: etaFor(fast),
    slowEtaDays: etaFor(slow),
  };
}

export type YouVsYouRow = {
  key: string;
  label: string;
  moduleDot: "brass" | "ember" | "sage" | "periwinkle" | "orchid" | "cyan" | "rose";
  nowFormatted: string;
  thenText: string;
  sparkline: number[];
};

export type YouVsYouModel = {
  compareDate: string;
  hero: string | null;
  rows: YouVsYouRow[];
  unlockHints: string[];
  trustLine: string;
};

function avg(arr: readonly number[]): number | null {
  if (arr.length === 0) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function median(arr: readonly number[]): number {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 !== 0 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function buildYouVsYou(input: {
  ctx: CompassDataContext;
  weeksAgo: number;
  startSnapshot?: StartSnapshot | null;
  moods?: readonly DailyMoodCheckIn[];
}): YouVsYouModel {
  const { ctx, weeksAgo } = input;
  const clampedWeeks = Math.max(1, Math.min(26, Math.round(weeksAgo)));
  const compareDate = addDaysToKey(ctx.today, -clampedWeeks * 7);
  const windowDays = 14;
  const nowFrom = addDaysToKey(ctx.today, -(windowDays - 1));
  const thenFrom = addDaysToKey(compareDate, -(windowDays - 1));

  const valid = validSessions(ctx.sessions);
  const rows: YouVsYouRow[] = [];
  const unlockHints: string[] = [];

  // North star hero then vs now
  let hero: string | null = null;
  const ns = ctx.northStar;
  if (ns?.metric && ns.unit && ns.targetValue !== undefined) {
    const readings = ctx.measurements
      .filter((m) => m.type === ns.metric)
      .slice()
      .sort(compareMeasurements);
    const latest = readings.at(-1);
    const earlier = readings.filter((m) => (m.date ?? m.timestamp.slice(0, 10)) <= compareDate).at(-1);
    const nowVal = latest ? measurementValueIn(latest, ns.unit) : null;
    const thenVal = earlier ? measurementValueIn(earlier, ns.unit) : null;
    if (nowVal !== null && thenVal !== null) {
      const diff = nowVal - thenVal;
      const dir = diff < 0 ? "Down" : diff > 0 ? "Up" : "Steady";
      const rem = Math.abs(ns.targetValue - nowVal);
      hero =
        diff === 0
          ? `${thenVal.toFixed(1)} to ${nowVal.toFixed(1)} ${ns.unit}. Holding steady. ${rem.toFixed(1)} ${ns.unit} to go.`
          : `${thenVal.toFixed(1)} to ${nowVal.toFixed(1)} ${ns.unit}. ${dir} ${Math.abs(diff).toFixed(1)} ${ns.unit}. ${rem.toFixed(1)} ${ns.unit} to go.`;
    }
  }

  // Helper to compare two daily numeric series (gate: >= 4 logged days each side)
  const dailyEntries = (
    extractor: (date: string) => number | null,
  ): { nowVals: number[]; thenVals: number[]; spark: number[] } => {
    const nowVals: number[] = [];
    const thenVals: number[] = [];
    const spark: number[] = [];
    for (let i = 0; i < windowDays; i++) {
      const nv = extractor(addDaysToKey(nowFrom, i));
      if (nv !== null) nowVals.push(nv);
      const tv = extractor(addDaysToKey(thenFrom, i));
      if (tv !== null) thenVals.push(tv);
    }
    for (let w = 25; w >= 0; w--) {
      const ws = addDaysToKey(ctx.today, -w * 7 - 6);
      const bucket: number[] = [];
      for (let d = 0; d < 7; d++) {
        const v = extractor(addDaysToKey(ws, d));
        if (v !== null) bucket.push(v);
      }
      const a = avg(bucket);
      if (a !== null) spark.push(Number(a.toFixed(1)));
    }
    return { nowVals, thenVals, spark };
  };

  const pushComparison = (
    key: string,
    label: string,
    moduleDot: YouVsYouRow["moduleDot"],
    nowVals: number[],
    thenVals: number[],
    sparkline: number[],
    gate: number,
    unitLabel: string,
    decimals = 0,
  ) => {
    if (nowVals.length >= gate && thenVals.length >= gate) {
      const nA = avg(nowVals)!;
      const tA = avg(thenVals)!;
      const pct = tA > 0 ? Math.round(((nA - tA) / tA) * 100) : 0;
      const dir = pct > 0 ? `Up ${pct}%.` : pct < 0 ? `Down ${Math.abs(pct)}%.` : "Steady.";
      rows.push({
        key,
        label,
        moduleDot,
        nowFormatted: `${nA.toFixed(decimals)}${unitLabel}`,
        thenText: `Then ${tA.toFixed(decimals)}${unitLabel}. ${dir}`,
        sparkline,
      });
    } else {
      const need = Math.max(0, gate - nowVals.length);
      if (need > 0 && nowVals.length > 0) {
        unlockHints.push(`${label} needs ${need} more ${key === "sleep" ? "nights" : "days"}`);
      }
    }
  };

  // Training sessions/week (gate: 3 valid sessions each side)
  const nowSess = valid.filter((s) => (s.date ?? "") >= nowFrom && (s.date ?? "") <= ctx.today);
  const thenSess = valid.filter((s) => (s.date ?? "") >= thenFrom && (s.date ?? "") <= compareDate);
  if (nowSess.length >= 3 && thenSess.length >= 3) {
    const nowVol = avg(nowSess.map((s) => fromKg(sessionVolumeKg(s), ctx.weightUnit)))!;
    const thenVol = avg(thenSess.map((s) => fromKg(sessionVolumeKg(s), ctx.weightUnit)))!;
    const pct = thenVol > 0 ? Math.round(((nowVol - thenVol) / thenVol) * 100) : 0;
    const dir = pct > 0 ? `Up ${pct}%.` : pct < 0 ? `Down ${Math.abs(pct)}%.` : "Steady.";
    rows.push({
      key: "volume",
      label: "Volume per session",
      moduleDot: "ember",
      nowFormatted: `${Math.round(nowVol).toLocaleString()} ${ctx.weightUnit}`,
      thenText: `Then ${Math.round(thenVol).toLocaleString()} ${ctx.weightUnit}. ${dir}`,
      sparkline: [],
    });
  }

  // Protein
  const prot = dailyEntries((d) => {
    const meals = ctx.dailyActivities[d]?.meals;
    if (!meals?.length) return null;
    const sum = meals.reduce((acc, m) => acc + (m.protein ?? 0), 0);
    return sum > 0 ? sum : null;
  });
  pushComparison("protein", "Protein per day", "sage", prot.nowVals, prot.thenVals, prot.spark, 4, " g", 0);

  // Sleep
  const sleep = dailyEntries((d) => {
    const sl = ctx.dailyActivities[d]?.sleep;
    if (!sl?.length) return null;
    const min = sl.reduce((acc, s) => {
      if (!s.startedAt || !s.endedAt) return acc;
      return acc + (new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime()) / 60_000;
    }, 0);
    return min > 0 ? min / 60 : null;
  });
  pushComparison("sleep", "Average sleep", "orchid", sleep.nowVals, sleep.thenVals, sleep.spark, 4, " h", 1);

  // Steps
  const steps = dailyEntries((d) => {
    const v = ctx.steps[d];
    return typeof v === "number" && v > 0 ? v : null;
  });
  pushComparison("steps", "Steps per day", "periwinkle", steps.nowVals, steps.thenVals, steps.spark, 4, "", 0);

  // Water
  const water = dailyEntries((d) => {
    const w = ctx.dailyActivities[d]?.water;
    if (!w?.length) return null;
    const ml = w.reduce((acc, e) => acc + (e.amountMl ?? 0), 0);
    return ml > 0 ? ml / 1000 : null;
  });
  pushComparison("water", "Water per day", "cyan", water.nowVals, water.thenVals, water.spark, 4, " L", 1);

  // Mood
  const moodMap = new Map<string, number>();
  const moodScore: Record<DailyMoodCheckIn["mood"], number> = {
    low: 1,
    meh: 2,
    okay: 3,
    good: 4,
    great: 5,
  };
  for (const m of input.moods ?? []) {
    moodMap.set(m.date, moodScore[m.mood]);
  }
  const mood = dailyEntries((d) => moodMap.get(d) ?? null);
  pushComparison("mood", "Average mood", "rose", mood.nowVals, mood.thenVals, mood.spark, 4, "/5", 1);

  // Trust line over the comparison window
  const loggedDays = new Set<string>();
  const spanTotal = 56;
  const spanStart = addDaysToKey(ctx.today, -(spanTotal - 1));
  for (const s of valid) {
    if (s.date && s.date >= spanStart && s.date <= ctx.today) loggedDays.add(s.date);
  }
  for (const [d, act] of Object.entries(ctx.dailyActivities)) {
    if (d < spanStart || d > ctx.today) continue;
    if ((act.meals?.length ?? 0) > 0 || (act.sleep?.length ?? 0) > 0 || (act.water?.length ?? 0) > 0) {
      loggedDays.add(d);
    }
  }
  for (const d of Object.keys(ctx.steps)) {
    if (d >= spanStart && d <= ctx.today && (ctx.steps[d] ?? 0) > 0) loggedDays.add(d);
  }

  return {
    compareDate,
    hero,
    rows,
    unlockHints,
    trustLine: buildDataTrustLine(loggedDays.size, spanTotal),
  };
}

export type PatternCard = {
  id: string;
  label: string;
  sentence: string;
  evidence: string;
  tryTarget: ExperimentTargetKey;
  watch: MeasureKey;
};

/**
 * With vs without habit patterns (Section 7.6).
 * Gate: at least 5 days on each side. Shows a range, never causal verbs.
 */
export function buildPatterns(input: {
  ctx: CompassDataContext;
  targets: readonly TargetItem[];
}): PatternCard[] {
  const { ctx, targets } = input;
  const proteinGoal = targets.find((t) => t.key === "protein")?.value ?? ctx.proteinTarget;
  const waterGoalL = targets.find((t) => t.key === "water")?.value ?? 2.5;
  const patterns: PatternCard[] = [];

  const valid = validSessions(ctx.sessions);
  const volumeByDay = new Map<string, number>();
  for (const s of valid) {
    if (!s.date) continue;
    volumeByDay.set(s.date, (volumeByDay.get(s.date) ?? 0) + sessionVolumeKg(s));
  }

  const compareRange = (
    id: string,
    label: string,
    withVals: number[],
    withoutVals: number[],
    tryTarget: ExperimentTargetKey,
    watch: MeasureKey,
  ) => {
    if (withVals.length < 5 || withoutVals.length < 5) return;
    const withAvg = avg(withVals)!;
    const withoutAvg = avg(withoutVals)!;
    if (withoutAvg <= 0) return;
    const pct = ((withAvg - withoutAvg) / withoutAvg) * 100;
    if (Math.abs(pct) < 5) return;
    const low = Math.max(1, Math.round(Math.abs(pct) * 0.75));
    const high = Math.round(Math.abs(pct) * 1.25);
    const dir = pct >= 0 ? "higher" : "lower";
    patterns.push({
      id,
      label,
      sentence: `Session volume ran ${low} to ${high}% ${dir} on days with ${label.toLowerCase()}.`,
      evidence: `n = ${withVals.length} with, n = ${withoutVals.length} without`,
      tryTarget,
      watch,
    });
  };

  const sleepWith: number[] = [];
  const sleepWithout: number[] = [];
  const waterWith: number[] = [];
  const waterWithout: number[] = [];
  const protWith: number[] = [];
  const protWithout: number[] = [];

  for (const [date, vol] of volumeByDay.entries()) {
    if (vol <= 0) continue;
    const act = ctx.dailyActivities[date];
    const sleepHrs = (act?.sleep ?? []).reduce((sum, s) => {
      if (!s.startedAt || !s.endedAt) return sum;
      return sum + (new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime()) / 3_600_000;
    }, 0);
    if (sleepHrs > 0) {
      if (sleepHrs >= 7.5) sleepWith.push(vol);
      else sleepWithout.push(vol);
    }
    const waterL = (act?.water ?? []).reduce((sum, w) => sum + (w.amountMl ?? 0), 0) / 1000;
    if (waterL > 0) {
      if (waterL >= waterGoalL) waterWith.push(vol);
      else waterWithout.push(vol);
    }
    const protG = (act?.meals ?? []).reduce((sum, m) => sum + (m.protein ?? 0), 0);
    if (protG > 0 && proteinGoal > 0) {
      if (protG >= proteinGoal) protWith.push(vol);
      else protWithout.push(vol);
    }
  }

  compareRange("sleep-75", "7.5 h or more sleep", sleepWith, sleepWithout, "sleep", "sessionVolume");
  compareRange("water-target", "water at target", waterWith, waterWithout, "water", "sessionVolume");
  compareRange("protein-target", "protein at target", protWith, protWithout, "protein", "sessionVolume");

  return patterns;
}

export type YourWeekModel = {
  title: string;
  tiles: { key: string; label: string; value: string; note: string; accent: "ember" | "sage" | "brass" | "orchid" }[];
  weekDays: number[]; // 0..6 Monday-first indices with valid session
};

export function buildYourWeek(input: {
  ctx: CompassDataContext;
  targets: readonly TargetItem[];
}): YourWeekModel {
  const { ctx, targets } = input;
  const valid = validSessions(ctx.sessions);
  const weekStart = addDaysToKey(ctx.today, -6);

  const thisWeekSessions = valid.filter((s) => s.date && s.date >= weekStart && s.date <= ctx.today);
  const priorCounts: number[] = [];
  for (let w = 1; w <= 8; w++) {
    const end = addDaysToKey(weekStart, -1 - (w - 1) * 7);
    const start = addDaysToKey(end, -6);
    priorCounts.push(valid.filter((s) => s.date && s.date >= start && s.date <= end).length);
  }
  const usualSessions = priorCounts.some((c) => c > 0) ? Math.round(median(priorCounts)) : null;

  const tiles: YourWeekModel["tiles"] = [];
  tiles.push({
    key: "sessions",
    label: "Sessions",
    value: String(thisWeekSessions.length),
    note: usualSessions !== null ? `Usual ${usualSessions}` : "This week",
    accent: "ember",
  });

  // Protein avg
  const protVals: number[] = [];
  const sleepVals: number[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDaysToKey(weekStart, i);
    const act = ctx.dailyActivities[d];
    const p = (act?.meals ?? []).reduce((s, m) => s + (m.protein ?? 0), 0);
    if (p > 0) protVals.push(p);
    const sl = (act?.sleep ?? []).reduce((s, e) => {
      if (!e.startedAt || !e.endedAt) return s;
      return s + (new Date(e.endedAt).getTime() - new Date(e.startedAt).getTime()) / 3_600_000;
    }, 0);
    if (sl > 0) sleepVals.push(sl);
  }

  const proteinTarget = targets.find((t) => t.key === "protein")?.value ?? ctx.proteinTarget;
  const sleepTarget = targets.find((t) => t.key === "sleep")?.value ?? 8;

  if (protVals.length >= 3) {
    tiles.push({
      key: "protein",
      label: "Protein/day",
      value: `${Math.round(avg(protVals)!)} g`,
      note: `Target ${proteinTarget} g`,
      accent: "sage",
    });
  }
  if (sleepVals.length >= 3) {
    tiles.push({
      key: "sleep",
      label: "Sleep",
      value: `${avg(sleepVals)!.toFixed(1)} h`,
      note: `Target ${sleepTarget} h`,
      accent: "orchid",
    });
  }

  // North star change this week
  if (ctx.northStar?.metric && ctx.northStar.unit) {
    const ns = ctx.northStar;
    const metricName = ns.metric!;
    const unit = ns.unit!;
    const readings = ctx.measurements
      .filter((m) => m.type === metricName)
      .slice()
      .sort(compareMeasurements);
    const latest = readings.at(-1);
    const prev = readings.filter((m) => (m.date ?? m.timestamp.slice(0, 10)) <= weekStart).at(-1);
    if (latest && prev) {
      const a = measurementValueIn(prev, unit);
      const b = measurementValueIn(latest, unit);
      if (a !== null && b !== null) {
        const diff = b - a;
        tiles.push({
          key: "northstar",
          label: metricName[0]!.toUpperCase() + metricName.slice(1),
          value: `${diff > 0 ? "+" : ""}${diff.toFixed(1)} ${unit}`,
          note: "This week",
          accent: "brass",
        });
      }
    }
  }

  const trainingTarget = targets.find((t) => t.key === "trainingDays")?.value ?? 0;
  const metSessions = usualSessions !== null ? thisWeekSessions.length >= usualSessions : thisWeekSessions.length >= Math.max(1, trainingTarget);
  const metProt = protVals.length >= 3 && avg(protVals)! >= proteinTarget * 0.9;
  const metSleep = sleepVals.length >= 3 && avg(sleepVals)! >= sleepTarget * 0.9;
  const title = metSessions && metProt && metSleep
    ? "A full week"
    : metSessions
      ? "A steady one"
      : "A lighter week";

  const todayDow = (new Date(`${ctx.today}T12:00:00`).getDay() + 6) % 7;
  const monStart = addDaysToKey(ctx.today, -todayDow);
  const weekDays = Array.from(
    new Set(
      valid
        .filter((s) => s.date && s.date >= monStart && s.date <= ctx.today)
        .map((s) =>
          Math.round(
            (new Date(`${s.date}T12:00:00`).getTime() - new Date(`${monStart}T12:00:00`).getTime()) /
              86_400_000,
          ),
        )
        .filter((idx) => idx >= 0 && idx <= 6),
    ),
  ).sort((a, b) => a - b);

  return { title, tiles: tiles.slice(0, 4), weekDays };
}

export type ReturnRecognition = {
  gapDays: number;
  returnDate: string;
  title: string;
  detail: string;
};

/**
 * After a gap of >= 7 days without a valid session, the first session back
 * creates a calm, non-judgmental return recognition entry.
 */
export function detectReturnRecognition(
  sessions: readonly WorkoutSession[],
  weightUnit: "kg" | "lb" = "kg",
): ReturnRecognition | null {
  const valid = validSessions(sessions)
    .filter((s) => Boolean(s.date))
    .sort((a, b) => a.date!.localeCompare(b.date!));
  if (valid.length < 2) return null;

  const latest = valid[valid.length - 1]!;
  const previous = valid[valid.length - 2]!;
  const gapDays = Math.round(
    (new Date(`${latest.date}T12:00:00`).getTime() - new Date(`${previous.date}T12:00:00`).getTime()) /
      86_400_000,
  );
  if (gapDays < 7) return null;

  const priorVols = valid.slice(0, -1).slice(-8).map((s) => sessionVolumeKg(s));
  const usualVol = priorVols.length > 0 ? median(priorVols) : 0;
  const returnVol = sessionVolumeKg(latest);
  const ratio = usualVol > 0 ? returnVol / usualVol : 1;
  const detail =
    ratio >= 0.9
      ? `Your first session back matched your usual volume (${Math.round(fromKg(returnVol, weightUnit))} ${weightUnit}).`
      : `First session back logged at ${Math.round(fromKg(returnVol, weightUnit))} ${weightUnit}.`;

  return {
    gapDays,
    returnDate: latest.date!,
    title: `Back after ${gapDays} days.`,
    detail,
  };
}

export type StoryEntry = {
  id: string;
  date: string;
  chip: "Body" | "Forge" | "Nourish" | "Note" | "Experiment" | "Return";
  accent: "brass" | "ember" | "sage" | "rose" | "orchid";
  title: string;
  dataLine?: string;
  quote?: boolean;
};

/**
 * Positive-only vertical story timeline (Section 9.2).
 * Never emits negative or missed events. Max 20 newest-first.
 */
export function buildYourStory(input: {
  events: readonly AppEvent<any>[];
  pinnedNotes: readonly JournalEntry[];
  sessions: readonly WorkoutSession[];
  photos: readonly ProgressPhoto[];
  northStar?: NorthStar | null;
  weightUnit: "kg" | "lb";
}): StoryEntry[] {
  const entries: StoryEntry[] = [];

  const ret = detectReturnRecognition(input.sessions, input.weightUnit);
  if (ret) {
    entries.push({
      id: `return-${ret.returnDate}`,
      date: ret.returnDate,
      chip: "Return",
      accent: "brass",
      title: ret.title,
      dataLine: ret.detail,
    });
  }

  // First progress photo & each new pose
  const seenPoses = new Set<string>();
  const progressPhotos = [...input.photos]
    .filter((p) => p.kind !== "workout")
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const p of progressPhotos) {
    const pose = p.pose || p.kind || "front";
    if (!seenPoses.has(pose)) {
      seenPoses.add(pose);
      entries.push({
        id: `photo-${p.id}`,
        date: p.date,
        chip: "Body",
        accent: "brass",
        title: seenPoses.size === 1 ? "First progress photo" : `First ${pose} photo`,
      });
    }
  }

  // PR milestones (first, and every 10th)
  let prCount = 0;
  for (const s of validSessions(input.sessions).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))) {
    for (const pr of s.prs ?? []) {
      prCount += 1;
      if (prCount === 1 || prCount % 10 === 0) {
        entries.push({
          id: `pr-${s.id}-${prCount}`,
          date: s.date ?? dateKeyFromTimestamp(s.startedAt) ?? "",
          chip: "Forge",
          accent: "ember",
          title: prCount === 1 ? "First personal record" : `Personal record #${prCount}`,
          dataLine: `${pr.weight} ${pr.unit} × ${pr.reps}`,
        });
      }
    }
  }

  // Experiment events & target changes
  for (const ev of input.events) {
    const d = dateKeyFromTimestamp(ev.timestamp) ?? ev.timestamp.slice(0, 10);
    if (ev.type === "experiment.started") {
      entries.push({
        id: ev.id,
        date: d,
        chip: "Experiment",
        accent: "orchid",
        title: `Started ${ev.payload.targetKey} experiment`,
        dataLine: `${ev.payload.from} → ${ev.payload.to} for ${ev.payload.plannedDays} days`,
      });
    } else if (ev.type === "experiment.finished") {
      entries.push({
        id: ev.id,
        date: d,
        chip: "Experiment",
        accent: "orchid",
        title: `Finished ${ev.payload.targetKey} experiment`,
        dataLine: `Verdict: ${ev.payload.verdict}`,
      });
    } else if (ev.type === "experiment.resolved" && ev.payload.resolution === "adopted") {
      entries.push({
        id: ev.id,
        date: d,
        chip: "Experiment",
        accent: "brass",
        title: `Adopted ${ev.payload.targetKey} target`,
      });
    }
  }

  // Pinned journal notes
  for (const note of input.pinnedNotes) {
    entries.push({
      id: `note-${note.id}`,
      date: note.timestamp.slice(0, 10),
      chip: "Note",
      accent: "rose",
      title: note.text,
      quote: true,
    });
  }

  return entries
    .filter((e) => Boolean(e.date))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 20);
}
