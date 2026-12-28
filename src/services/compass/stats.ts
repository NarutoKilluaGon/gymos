import { sessionVolumeKg, fromKg } from "@/services/forge/load";
import { addDaysToKey } from "@/utils/date";
import { formatNumber } from "@/utils/format";
import type { CompassDataContext, CompassPeriod, CompassPeriodStats, CompassMetricDiff } from "./types";

function formatDiff(current: number, previous: number, label: string, isInteger = true, unitSuffix = ""): string {
  if (previous <= 0 && current <= 0) return `0 vs previous ${label}`;
  const diff = current - previous;
  const sign = diff > 0 ? "+" : diff < 0 ? "-" : "";
  const absVal = Math.abs(diff);
  const formattedVal = isInteger ? Math.round(absVal).toString() : absVal.toFixed(1);
  return `${sign}${formattedVal}${unitSuffix} vs previous ${label}`;
}

export function computeCompassStats(
  ctx: CompassDataContext,
  period: CompassPeriod,
): CompassPeriodStats {
  const isAll = period === "all";
  const days = period === "7d" ? 7 : period === "30d" ? 30 : period === "90d" ? 90 : 365;

  // Window bounds in local date keys. These used to be UTC (via
  // toISOString) while every stored day key is local, so users away from
  // UTC saw the window start a day off.
  const currentCutoffStr = isAll ? "" : addDaysToKey(ctx.today, -(days - 1));
  const previousCutoffStr = isAll ? "" : addDaysToKey(ctx.today, -(days * 2 - 1));

  // 1. Sessions & Volume & Gym time
  const currentSessions = ctx.sessions.filter((s) => {
    if (!s.endedAt || s.ignoreInAnalytics) return false;
    const d = s.date || (s.startedAt ? s.startedAt.slice(0, 10) : "");
    return d <= ctx.today && (isAll || d >= currentCutoffStr);
  });

  const previousSessions = isAll
    ? []
    : ctx.sessions.filter((s) => {
        if (!s.endedAt || s.ignoreInAnalytics) return false;
        const d = s.date || (s.startedAt ? s.startedAt.slice(0, 10) : "");
        return d >= previousCutoffStr && d < currentCutoffStr;
      });

  const curSessCount = currentSessions.length;
  const prevSessCount = previousSessions.length;

  // Volume
  const curVolKg = currentSessions.reduce((acc, s) => acc + sessionVolumeKg(s), 0);
  const prevVolKg = previousSessions.reduce((acc, s) => acc + sessionVolumeKg(s), 0);
  const curVolUser = Math.round(fromKg(curVolKg, ctx.weightUnit));
  const prevVolUser = Math.round(fromKg(prevVolKg, ctx.weightUnit));

  // Time in gym (sum durationMs)
  const curDurationMs = currentSessions.reduce((acc, s) => acc + (s.durationMs || 0), 0);
  const prevDurationMs = previousSessions.reduce((acc, s) => acc + (s.durationMs || 0), 0);

  // Avg session length
  const curAvgLengthMin = curSessCount > 0 ? Math.round(curDurationMs / curSessCount / 60_000) : 0;
  const prevAvgLengthMin = prevSessCount > 0 ? Math.round(prevDurationMs / prevSessCount / 60_000) : 0;

  // 2. Nutrition, Sleep, Steps, Days on target
  let curProteinSum = 0;
  let curProteinDays = 0;
  let prevProteinSum = 0;
  let prevProteinDays = 0;

  let curSleepSumMin = 0;
  let curSleepDays = 0;
  let prevSleepSumMin = 0;
  let prevSleepDays = 0;

  let curStepsSum = 0;
  let curStepsDays = 0;
  let prevStepsSum = 0;
  let prevStepsDays = 0;

  let curDaysOnTarget = 0;
  let prevDaysOnTarget = 0;

  for (const [dateKey, act] of Object.entries(ctx.dailyActivities)) {
    if (dateKey > ctx.today) continue;
    const isCurrent = isAll || dateKey >= currentCutoffStr;
    const isPrevious = !isAll && dateKey >= previousCutoffStr && dateKey < currentCutoffStr;

    if (!isCurrent && !isPrevious) continue;

    // Meals
    if (act.meals && act.meals.length > 0) {
      let dayCal = 0;
      let dayProt = 0;
      for (const m of act.meals) {
        dayCal += m.calories || 0;
        dayProt += m.protein || 0;
      }
      if (isCurrent) {
        curProteinSum += dayProt;
        curProteinDays++;
        if (ctx.calorieTarget > 0 && Math.abs(dayCal - ctx.calorieTarget) / ctx.calorieTarget <= 0.1) {
          curDaysOnTarget++;
        }
      } else if (isPrevious) {
        prevProteinSum += dayProt;
        prevProteinDays++;
        if (ctx.calorieTarget > 0 && Math.abs(dayCal - ctx.calorieTarget) / ctx.calorieTarget <= 0.1) {
          prevDaysOnTarget++;
        }
      }
    }

    // Sleep
    if (act.sleep && act.sleep.length > 0) {
      let daySleepMin = 0;
      for (const sl of act.sleep) {
        if (sl.startedAt && sl.endedAt) {
          daySleepMin += (new Date(sl.endedAt).getTime() - new Date(sl.startedAt).getTime()) / 60_000;
        }
      }
      if (daySleepMin > 0) {
        if (isCurrent) {
          curSleepSumMin += daySleepMin;
          curSleepDays++;
        } else if (isPrevious) {
          prevSleepSumMin += daySleepMin;
          prevSleepDays++;
        }
      }
    }

  }

  // Steps have their own store: a steps-only day need not have a daily blob.
  for (const [dateKey, stepsVal] of Object.entries(ctx.steps)) {
    if (dateKey > ctx.today || !Number.isFinite(stepsVal) || stepsVal < 0) continue;
    if (isAll || dateKey >= currentCutoffStr) {
      curStepsSum += stepsVal;
      curStepsDays++;
    } else if (dateKey >= previousCutoffStr) {
      prevStepsSum += stepsVal;
      prevStepsDays++;
    }
  }

  const curAvgProtein = curProteinDays > 0 ? Math.round(curProteinSum / curProteinDays) : 0;
  const prevAvgProtein = prevProteinDays > 0 ? Math.round(prevProteinSum / prevProteinDays) : 0;

  const curAvgSleepHours = curSleepDays > 0 ? Number((curSleepSumMin / curSleepDays / 60).toFixed(1)) : 0;
  const prevAvgSleepHours = prevSleepDays > 0 ? Number((prevSleepSumMin / prevSleepDays / 60).toFixed(1)) : 0;

  const curAvgSteps = curStepsDays > 0 ? Math.round(curStepsSum / curStepsDays) : 0;
  const prevAvgSteps = prevStepsDays > 0 ? Math.round(prevStepsSum / prevStepsDays) : 0;

  const periodLabel =
    period === "7d" ? "7D" : period === "30d" ? "30D" : period === "90d" ? "90D" : "All";

  const formatHoursMin = (ms: number) => {
    const totalMin = Math.round(ms / 60_000);
    const hrs = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (hrs > 0) return `${hrs}h ${m}m`;
    return `${m}m`;
  };

  const sessionsDiff: CompassMetricDiff = {
    value: curSessCount,
    formatted: String(curSessCount),
    diffText: isAll ? "All time" : formatDiff(curSessCount, prevSessCount, periodLabel),
  };

  const volumeDiff: CompassMetricDiff = {
    value: curVolUser,
    formatted: `${formatNumber(curVolUser)} ${ctx.weightUnit}`,
    diffText: isAll ? "All time" : formatDiff(curVolUser, prevVolUser, periodLabel, true, ` ${ctx.weightUnit}`),
  };

  const gymTimeDiff: CompassMetricDiff = {
    value: curDurationMs,
    formatted: formatHoursMin(curDurationMs),
    diffText: isAll ? "All time" : formatDiff(Math.round(curDurationMs / 60_000), Math.round(prevDurationMs / 60_000), periodLabel, true, " min"),
  };

  const avgLengthDiff: CompassMetricDiff = {
    value: curAvgLengthMin,
    formatted: `${curAvgLengthMin}m`,
    diffText: isAll ? "All time" : formatDiff(curAvgLengthMin, prevAvgLengthMin, periodLabel, true, "m"),
  };

  const proteinDiff: CompassMetricDiff = {
    value: curAvgProtein,
    formatted: `${curAvgProtein}g`,
    diffText: isAll ? "All time" : formatDiff(curAvgProtein, prevAvgProtein, periodLabel, true, "g"),
  };

  const sleepDiff: CompassMetricDiff = {
    value: curAvgSleepHours,
    formatted: `${curAvgSleepHours.toFixed(1)}h`,
    diffText: isAll ? "All time" : formatDiff(curAvgSleepHours, prevAvgSleepHours, periodLabel, false, "h"),
  };

  const stepsDiff: CompassMetricDiff = {
    value: curAvgSteps,
    formatted: curAvgSteps.toLocaleString(),
    diffText: isAll ? "All time" : formatDiff(curAvgSteps, prevAvgSteps, periodLabel),
  };

  const onTargetDiff: CompassMetricDiff = {
    value: curDaysOnTarget,
    formatted: `${curDaysOnTarget}d`,
    diffText: isAll ? "All time" : formatDiff(curDaysOnTarget, prevDaysOnTarget, periodLabel, true, "d"),
  };

  // Adherence is a share of the days that were logged, so it reports the
  // sample size it was computed from and never treats an unlogged day as
  // a miss. The screen hides this row below 7 logged days.
  const curAdherencePct =
    curProteinDays > 0 ? Math.round((curDaysOnTarget / curProteinDays) * 100) : 0;
  const prevAdherencePct =
    prevProteinDays > 0 ? Math.round((prevDaysOnTarget / prevProteinDays) * 100) : 0;

  const calorieAdherenceDiff: CompassMetricDiff = {
    value: curAdherencePct,
    formatted: `${curAdherencePct}%`,
    diffText: isAll
      ? `${curDaysOnTarget} of ${curProteinDays} logged days within 10% of ${ctx.calorieTarget} kcal`
      : formatDiff(curAdherencePct, prevAdherencePct, periodLabel, true, "%"),
    n: curProteinDays,
  };

  const samples: [CompassMetricDiff, number, number][] = [
    [sessionsDiff, curSessCount, prevSessCount],
    [volumeDiff, curSessCount, prevSessCount],
    [gymTimeDiff, curSessCount, prevSessCount],
    [avgLengthDiff, curSessCount, prevSessCount],
    [proteinDiff, curProteinDays, prevProteinDays],
    [sleepDiff, curSleepDays, prevSleepDays],
    [stepsDiff, curStepsDays, prevStepsDays],
    [onTargetDiff, curProteinDays, prevProteinDays],
    [calorieAdherenceDiff, curProteinDays, prevProteinDays],
  ];
  for (const [metric, currentN, previousN] of samples) {
    metric.n = currentN;
    if (currentN === 0) metric.formatted = "—";
    if (currentN === 0 || (!isAll && previousN === 0)) metric.diffText = "";
  }

  return {
    sessions: sessionsDiff,
    volume: volumeDiff,
    timeInGym: gymTimeDiff,
    avgSessionLength: avgLengthDiff,
    avgProtein: proteinDiff,
    avgSleep: sleepDiff,
    avgSteps: stepsDiff,
    daysOnTarget: onTargetDiff,
    calorieAdherence: calorieAdherenceDiff,
  };
}
