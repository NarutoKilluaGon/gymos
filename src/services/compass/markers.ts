import { sessionVolumeKg, fromKg } from "@/services/forge/load";
import { dateKeyFromTimestamp, toDateKey } from "@/utils/date";
import type { CompassDataContext, ChangeMarker, EraComparison, EraMetric } from "./types";

export function extractChangeMarkers(ctx: CompassDataContext): ChangeMarker[] {
  const eligibleEventTypes = new Set([
    "plan.activated",
    "plan.day.edited",
    "supplement.created",
    "supplement.archived",
    "target.changed",
    "deload.toggled",
    "northstar.changed",
    "module.toggled",
  ]);

  const markers: ChangeMarker[] = [];

  for (const event of ctx.events) {
    if (!eligibleEventTypes.has(event.type)) continue;

    const payload = event.payload as any;
    let title = "Change";
    let summary = "Settings updated";

    switch (event.type) {
      case "plan.activated":
        title = "Plan switched";
        summary = payload?.planName ? `Switched to "${payload.planName}"` : "Active plan changed";
        break;
      case "plan.day.edited":
        title = "Plan edited";
        summary = payload?.dayName ? `Updated "${payload.dayName}" exercises` : "Training day updated";
        break;
      case "supplement.created":
        title = "Supplement started";
        summary = payload?.name ? `Started ${payload.name}` : "New supplement added";
        break;
      case "supplement.archived":
        title = "Supplement stopped";
        summary = payload?.name ? `Stopped ${payload.name}` : "Supplement archived";
        break;
      case "target.changed":
        title = "Target changed";
        summary =
          payload?.metric && payload?.to !== undefined
            ? `${payload.metric} target set to ${payload.to}`
            : "Daily target modified";
        break;
      case "deload.toggled":
        title = "Deload toggled";
        summary = payload?.enabled ? "Deload week enabled" : "Deload week disabled";
        break;
      case "northstar.changed":
        title = "North star updated";
        summary = payload?.title ? `North star set to "${payload.title}"` : "Goal updated";
        break;
      case "module.toggled":
        title = "Module toggled";
        summary = payload?.module ? `${payload.module} module updated` : "Module updated";
        break;
    }

    markers.push({
      id: event.id,
      date: dateKeyFromTimestamp(event.timestamp) ?? event.timestamp.slice(0, 10),
      timestamp: event.timestamp,
      eventType: event.type,
      title,
      summary,
    });
  }

  // Sort newest first
  return markers.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function buildEraComparison(
  marker: ChangeMarker,
  ctx: CompassDataContext,
  allMarkers: ChangeMarker[],
): EraComparison {
  const markerTime = new Date(marker.timestamp).getTime();
  const dayMs = 86_400_000;

  // Find adjacent marker timestamps if closer than 14 days
  const nextLaterMarker = [...allMarkers]
    .filter((m) => new Date(m.timestamp).getTime() > markerTime)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))[0];

  const prevEarlierMarker = [...allMarkers]
    .filter((m) => new Date(m.timestamp).getTime() < markerTime)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];

  const beforeSpanMs = prevEarlierMarker
    ? Math.min(14 * dayMs, markerTime - new Date(prevEarlierMarker.timestamp).getTime())
    : 14 * dayMs;

  const afterSpanMs = nextLaterMarker
    ? Math.min(14 * dayMs, new Date(nextLaterMarker.timestamp).getTime() - markerTime)
    : 14 * dayMs;

  const beforeStartMs = markerTime - beforeSpanMs;
  const afterEndMs = markerTime + afterSpanMs;

  const beforeStartStr = toDateKey(new Date(beforeStartMs));
  const markerDateStr = marker.date;
  const afterEndStr = toDateKey(new Date(afterEndMs));

  // 1. Workout Volume
  const sessionsBefore = ctx.sessions.filter((s) => {
    if (!s.endedAt) return false;
    const d = s.date || (s.startedAt ? s.startedAt.slice(0, 10) : "");
    return d >= beforeStartStr && d < markerDateStr;
  });

  const sessionsAfter = ctx.sessions.filter((s) => {
    if (!s.endedAt) return false;
    const d = s.date || (s.startedAt ? s.startedAt.slice(0, 10) : "");
    return d >= markerDateStr && d <= afterEndStr;
  });

  const volBeforeKg = sessionsBefore.reduce((acc, s) => acc + sessionVolumeKg(s), 0);
  const volAfterKg = sessionsAfter.reduce((acc, s) => acc + sessionVolumeKg(s), 0);
  const volBeforeAvg = sessionsBefore.length > 0 ? Math.round(fromKg(volBeforeKg / sessionsBefore.length, ctx.weightUnit)) : null;
  const volAfterAvg = sessionsAfter.length > 0 ? Math.round(fromKg(volAfterKg / sessionsAfter.length, ctx.weightUnit)) : null;

  const volDiffPct =
    volBeforeAvg !== null && volAfterAvg !== null && volBeforeAvg > 0
      ? Math.round(((volAfterAvg - volBeforeAvg) / volBeforeAvg) * 100)
      : null;

  // 2. Nutrition: Average protein
  let protBeforeSum = 0;
  let protBeforeN = 0;
  let protAfterSum = 0;
  let protAfterN = 0;

  // 3. Sleep: Average hours
  let sleepBeforeMin = 0;
  let sleepBeforeN = 0;
  let sleepAfterMin = 0;
  let sleepAfterN = 0;

  // 4. Steps: Average daily steps
  let stepsBeforeSum = 0;
  let stepsBeforeN = 0;
  let stepsAfterSum = 0;
  let stepsAfterN = 0;

  for (const [dateKey, act] of Object.entries(ctx.dailyActivities)) {
    const isBefore = dateKey >= beforeStartStr && dateKey < markerDateStr;
    const isAfter = dateKey >= markerDateStr && dateKey <= afterEndStr;
    if (!isBefore && !isAfter) continue;

    // Protein
    if (act.meals && act.meals.length > 0) {
      let p = 0;
      for (const m of act.meals) p += m.protein || 0;
      if (p > 0) {
        if (isBefore) {
          protBeforeSum += p;
          protBeforeN++;
        } else {
          protAfterSum += p;
          protAfterN++;
        }
      }
    }

    // Sleep
    if (act.sleep && act.sleep.length > 0) {
      let sm = 0;
      for (const sl of act.sleep) {
        if (sl.startedAt && sl.endedAt) {
          sm += (new Date(sl.endedAt).getTime() - new Date(sl.startedAt).getTime()) / 60_000;
        }
      }
      if (sm > 0) {
        if (isBefore) {
          sleepBeforeMin += sm;
          sleepBeforeN++;
        } else {
          sleepAfterMin += sm;
          sleepAfterN++;
        }
      }
    }

    // Steps from ctx.steps
    const stepsVal = ctx.steps[dateKey];
    if (typeof stepsVal === "number" && stepsVal > 0) {
      if (isBefore) {
        stepsBeforeSum += stepsVal;
        stepsBeforeN++;
      } else {
        stepsAfterSum += stepsVal;
        stepsAfterN++;
      }
    }
  }

  const protBeforeAvg = protBeforeN > 0 ? Math.round(protBeforeSum / protBeforeN) : null;
  const protAfterAvg = protAfterN > 0 ? Math.round(protAfterSum / protAfterN) : null;
  const protDiffPct =
    protBeforeAvg !== null && protAfterAvg !== null && protBeforeAvg > 0
      ? Math.round(((protAfterAvg - protBeforeAvg) / protBeforeAvg) * 100)
      : null;

  const sleepBeforeAvg = sleepBeforeN > 0 ? Number((sleepBeforeMin / sleepBeforeN / 60).toFixed(1)) : null;
  const sleepAfterAvg = sleepAfterN > 0 ? Number((sleepAfterMin / sleepAfterN / 60).toFixed(1)) : null;
  const sleepDiffPct =
    sleepBeforeAvg !== null && sleepAfterAvg !== null && sleepBeforeAvg > 0
      ? Math.round(((sleepAfterAvg - sleepBeforeAvg) / sleepBeforeAvg) * 100)
      : null;

  const stepsBeforeAvg = stepsBeforeN > 0 ? Math.round(stepsBeforeSum / stepsBeforeN) : null;
  const stepsAfterAvg = stepsAfterN > 0 ? Math.round(stepsAfterSum / stepsAfterN) : null;
  const stepsDiffPct =
    stepsBeforeAvg !== null && stepsAfterAvg !== null && stepsBeforeAvg > 0
      ? Math.round(((stepsAfterAvg - stepsBeforeAvg) / stepsBeforeAvg) * 100)
      : null;

  const metrics: EraMetric[] = [
    {
      key: "volume",
      label: "Session volume",
      unit: ctx.weightUnit,
      module: "forge",
      beforeAvg: volBeforeAvg,
      beforeN: sessionsBefore.length,
      afterAvg: volAfterAvg,
      afterN: sessionsAfter.length,
      diffPct: volDiffPct,
      isGateMet: sessionsBefore.length >= 4 && sessionsAfter.length >= 4,
    },
    {
      key: "protein",
      label: "Daily protein",
      unit: "g",
      module: "nourish",
      beforeAvg: protBeforeAvg,
      beforeN: protBeforeN,
      afterAvg: protAfterAvg,
      afterN: protAfterN,
      diffPct: protDiffPct,
      isGateMet: protBeforeN >= 4 && protAfterN >= 4,
    },
    {
      key: "sleep",
      label: "Sleep duration",
      unit: "h",
      module: "sleep",
      beforeAvg: sleepBeforeAvg,
      beforeN: sleepBeforeN,
      afterAvg: sleepAfterAvg,
      afterN: sleepAfterN,
      diffPct: sleepDiffPct,
      isGateMet: sleepBeforeN >= 4 && sleepAfterN >= 4,
    },
    {
      key: "steps",
      label: "Daily steps",
      unit: "",
      module: "move",
      beforeAvg: stepsBeforeAvg,
      beforeN: stepsBeforeN,
      afterAvg: stepsAfterAvg,
      afterN: stepsAfterN,
      diffPct: stepsDiffPct,
      isGateMet: stepsBeforeN >= 4 && stepsAfterN >= 4,
    },
  ];

  return {
    marker,
    windowDays: Math.round(Math.max(beforeSpanMs, afterSpanMs) / dayMs),
    beforeWindow: { from: beforeStartStr, to: markerDateStr },
    afterWindow: { from: markerDateStr, to: afterEndStr },
    metrics,
  };
}
