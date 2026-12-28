import { Screen } from "@/components/ds/screen";
import { northStarProgress } from "@/services/north-star-progress";
import { compareMeasurements, measurementTime, measurementValueIn } from "@/services/measurement-values";
import {
  PatternsSection,
  TargetsAndExperimentsSection,
  YourStorySection,
  YourWeekSection,
  YouVsYouSection,
} from "@/components/compass/v2-sections";
import {
  buildPatterns,
  buildTrajectoryProjection,
  buildYourStory,
  buildYourWeek,
  buildYouVsYou,
  daysSinceFirstActivity,
  selectColdStartState,
} from "@/services/compass/v2-builders";
import { getTargets, updateTargetValue } from "@/services/targets";
import {
  finishExperiment,
  getExperiments,
  resolveExperiment,
} from "@/storage/repositories/experiments";
import { getAllMoodCheckIns } from "@/storage/repositories/mood";
import { getStartSnapshot } from "@/storage/repositories/start-snapshot";
import type { DailyMoodCheckIn, Experiment, StartSnapshot, TargetItem, TargetKey } from "@/types/experiments";
import React, { useCallback, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { authenticatePhotoAccess } from "@/storage/repositories/photo-lock";
import { Q } from "@/constants/quiet";
import { dismissFindingAction } from "@/services/compass/state";
import { getCompassFindings } from "@/services/compass/engine";
import { computeCompassStats } from "@/services/compass/stats";
import { computeTrainingArchetype } from "@/services/compass/archetype";
import { computeAdaptiveTdee } from "@/services/nourish/adaptive-tdee";
import { getPinnedJournalEntries } from "@/storage/repositories/journal";
import type { JournalEntry } from "@/types/gymos";
import { TabTourBanner } from "@/components/ds/tab-tour-banner";
import { sessionVolumeKg } from "@/services/forge/load";
import { dateKeyFromTimestamp } from "@/utils/date";
import { buildEraComparison, extractChangeMarkers } from "@/services/compass/markers";
import type {
  ChangeMarker,
  CompassDataContext,
  CompassPeriod,
  CompassPeriodStats,
  EraComparison,
  Finding,
} from "@/services/compass/types";
import { DetailChartView, type ChartDataPoint } from "@/components/compass/detail-chart";
import { NorthStarEditorSheet } from "@/components/dashboard/north-star-setup-card";
import { MonthlySummaryCard } from "@/components/insights/monthly-summary";
import { getMonthlySummaries } from "@/services/insights";
import type { MonthlySummary } from "@/types/insights";
import { EraView } from "@/components/compass/era-view";
import { PhotoTimelineView } from "@/components/compass/photo-compare";
import { BodySheet } from "@/components/quick-add/body-sheet";
import { RecordsView, getRecentRecords, type RecentRecordSummary } from "@/components/workouts/records-view";
import {
  convertWeight,
  convertLength,
  type WeightUnit,
  type LengthUnit,
} from "@/storage/repositories/preferences";
import {
  measurementPoints,
  weeklySessionPoints,
  weeklyVolumePoints,
  withinPeriod,
} from "@/services/compass/series";

export default function CompassScreen() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<CompassDataContext | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [period, setPeriod] = useState<CompassPeriod>("7d");
  const periodLabel =
    period === "7d" ? "7D" : period === "30d" ? "30D" : period === "90d" ? "90D" : "All time";
  const [bodySheetVisible, setBodySheetVisible] = useState(false);
  const [goalEditorVisible, setGoalEditorVisible] = useState(false);
  const [monthlies, setMonthlies] = useState<MonthlySummary[]>([]);
  const [pinnedNotes, setPinnedNotes] = useState<JournalEntry[]>([]);
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [moods, setMoods] = useState<DailyMoodCheckIn[]>([]);
  const [startSnapshot, setStartSnapshot] = useState<StartSnapshot | null>(null);
  const [compareWeeksAgo, setCompareWeeksAgo] = useState(4);

  // Subview navigation states
  const [selectedEraComparison, setSelectedEraComparison] = useState<EraComparison | null>(null);
  const [photoTimelineVisible, setPhotoTimelineVisible] = useState(false);
  const [recordsViewVisible, setRecordsViewVisible] = useState(false);
  const [activeChartMetric, setActiveChartMetric] = useState<{
    title: string;
    subtitle?: string;
    accent: string;
    unit: string;
    target?: number;
    points: ChartDataPoint[];
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      // The consistency calendar and monthly summary moved here from Hub's
      // Insights sheet, so they load alongside the Compass context.
      const [res, summaries, pinned, tList, expList, moodList, snap] = await Promise.all([
        getCompassFindings(),
        getMonthlySummaries().catch(() => [] as MonthlySummary[]),
        getPinnedJournalEntries().catch(() => [] as JournalEntry[]),
        getTargets().catch(() => [] as TargetItem[]),
        getExperiments().catch(() => [] as Experiment[]),
        getAllMoodCheckIns().catch(() => [] as DailyMoodCheckIn[]),
        getStartSnapshot().catch(() => null),
      ]);
      setContext(res.context);
      setFindings(res.findings);
      setMonthlies(summaries);
      setPinnedNotes(pinned);
      setTargets(tList);
      setExperiments(expList);
      setMoods(moodList);
      setStartSnapshot(snap);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  const handleDismissFinding = async (findingId: string) => {
    await dismissFindingAction(findingId);
    setFindings((prev) => prev.filter((f) => f.id !== findingId));
  };

  // If subviews are active, render them full screen
  if (selectedEraComparison) {
    return (
      <EraView
        comparison={selectedEraComparison}
        onBack={() => setSelectedEraComparison(null)}
      />
    );
  }

  if (activeChartMetric) {
    return (
      <DetailChartView
        title={activeChartMetric.title}
        subtitle={activeChartMetric.subtitle}
        moduleAccent={activeChartMetric.accent}
        unit={activeChartMetric.unit}
        points={activeChartMetric.points}
        targetValue={activeChartMetric.target}
        onBack={() => setActiveChartMetric(null)}
      />
    );
  }

  if (photoTimelineVisible && context) {
    return (
      <PhotoTimelineView
        photos={context.photos}
        onBack={() => setPhotoTimelineVisible(false)}
      />
    );
  }

  if (recordsViewVisible && context) {
    return (
      <RecordsView
        sessions={context.sessions}
        unit={context.weightUnit}
        onBack={() => setRecordsViewVisible(false)}
      />
    );
  }

  // Check empty state: fewer than 3 sessions and no meals
  const finishedSessionsCount = context?.sessions.filter((s) => Boolean(s.endedAt)).length ?? 0;
  const hasMeals = Object.values(context?.dailyActivities ?? {}).some(
    (act) => act.meals && act.meals.length > 0,
  );
  const hasMeasurements = (context?.measurements.length ?? 0) > 0;
  const isEmpty =
    !loading &&
    finishedSessionsCount < 3 &&
    !hasMeals &&
    !hasMeasurements &&
    !context?.northStar;

  if (isEmpty) {
    return (
      <Screen style={styles.root} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Compass</Text>
          <Text style={styles.headerSubtitle}>This week</Text>
        </View>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>
            Compass starts working after a few days of logging.
          </Text>
        </View>
      </Screen>
    );
  }

  // Readings carry their own unit; show them in the unit the user picked.
  function convertForDisplay(
    value: number,
    from: string | undefined,
    to: string,
  ): number {
    if (!from || from === to) return value;

    if (
      (from === "kg" || from === "lb") &&
      (to === "kg" || to === "lb")
    ) {
      return Math.round(
        convertWeight(value, from as WeightUnit, to as WeightUnit) * 10,
      ) / 10;
    }

    if (
      (from === "in" || from === "cm") &&
      (to === "in" || to === "cm")
    ) {
      return Math.round(
        convertLength(value, from as LengthUnit, to as LengthUnit) * 10,
      ) / 10;
    }

    return value;
  }

  // One row per measured type, each showing its own newest reading.
  const bodyRows = (["weight", "waist"] as const)
    .map((type) => {
      const unit =
        type === "weight"
          ? (context?.weightUnit ?? "lb")
          : (context?.lengthUnit ?? "in");

      return {
        type,
        label: type === "weight" ? "Weight" : "Waist",
        unit,
        points: measurementPoints(context?.measurements ?? [], type).map((p) => ({
          ...p,
          value: convertForDisplay(p.value, p.unit, unit),
          unit,
        })),
      };
    })
    .filter((row) => row.points.length > 0);

  const periodStats: CompassPeriodStats | null = context
    ? computeCompassStats(context, period)
    : null;

  const markers: ChangeMarker[] = context ? extractChangeMarkers(context) : [];

  // Headline calculations
  const measurements = context?.measurements ?? [];
  const waistMeasurements = measurements
    .filter((m) => m.type === "waist" && m.value > 0)
    .sort(compareMeasurements);

  const weightMeasurements = measurements
    .filter((m) => m.type === "weight" && m.value > 0)
    .sort(compareMeasurements);

  // Determine headline status
  let headlineSentence = "";
  // Only a goal with a saved baseline and target can fill the progress
  // line. Without both, the bar stays hidden: a half-filled track and an
  // ETA derived from a made-up 5-unit gap were both fabricated.
  let progressRatio: number | null = null;

  // If a North Star goal is set, drive the headline from that metric's own
  // readings. One reading is enough: the goal stores its own starting point,
  // so waiting for a second reading hid progress the app already had.
  const northStar = context?.northStar;
  const goalMetric = northStar?.metric;
  const goalUnit =
    northStar?.unit ??
    (goalMetric === "weight"
      ? (context?.weightUnit ?? "kg")
      : (context?.lengthUnit ?? "in"));

  const goalMeasurements = goalMetric
    ? measurements
        .filter((m) => m.type === goalMetric && m.value > 0)
        .sort(compareMeasurements)
    : [];

  // Without a goal, follow whichever tracked type has more readings.
  const trackWaist = waistMeasurements.length >= weightMeasurements.length;
  const primaryMeasurements =
    goalMetric
      ? goalMeasurements
      : trackWaist
        ? waistMeasurements
        : weightMeasurements;

  const metricName = goalMetric ?? (trackWaist ? "waist" : "weight");
  const metricUnit = goalMetric
    ? goalUnit
    : metricName === "weight"
      ? (context?.weightUnit ?? "kg")
      : (context?.lengthUnit ?? "in");

  if (northStar && goalMetric && primaryMeasurements.length >= 1) {
    // Goal progress line uses the goal's starting point and target.
    const latest = primaryMeasurements[primaryMeasurements.length - 1];
    // The reading keeps the unit it was logged in; compare in the goal's unit.
    const current = measurementValueIn(latest, goalUnit);
    const baseline = northStar.baseline;
    const target = northStar.targetValue;
    const dir = northStar.direction ?? "down";

    if (current === null) {
      headlineSentence = "This reading uses a different unit. Add a matching reading to see progress.";
    } else if (target !== undefined && dir === "maintain") {
      const distance = Math.abs(current - target);
      headlineSentence = distance < 0.05
        ? `At your target of ${target} ${metricUnit}.`
        : `${distance.toFixed(1)} ${metricUnit} ${current > target ? "above" : "below"} your target of ${target} ${metricUnit}.`;
    } else if (baseline !== undefined && target !== undefined && baseline !== target) {
      // Signed distance handles both increasing and decreasing goals.
      progressRatio = Math.min(1, Math.max(0, (current - baseline) / (target - baseline)));
      const remaining = target > baseline ? target - current : current - target;
      headlineSentence = remaining <= 0
        ? "100% of the way from your starting point to the target."
        : `${remaining.toFixed(1)} ${metricUnit} to go to your target of ${target} ${metricUnit}.`;
    } else {
      headlineSentence = "Add a starting point and target to this goal to see progress.";
    }
  } else if (primaryMeasurements.length === 0) {
    headlineSentence = `No ${metricName} readings yet.`;
  } else if (primaryMeasurements.length === 1) {
    headlineSentence = `Needs one more ${metricName} reading to show a trend.`;
  } else {
    // No goal: report what the readings actually did. No weeks-to-target
    // estimate, because there is no target to estimate against.
    const first = primaryMeasurements[0];
    const last = primaryMeasurements[primaryMeasurements.length - 1];
    const firstValue = convertForDisplay(first.value, first.unit, metricUnit);
    const lastValue = convertForDisplay(last.value, last.unit, metricUnit);
    const diff = lastValue - firstValue;
    const spanDays = Math.round(
      (measurementTime(last) - measurementTime(first)) /
        86_400_000,
    );
    const current = Number.isInteger(lastValue)
      ? String(lastValue)
      : lastValue.toFixed(1);
    const change = Math.abs(diff).toFixed(1);

    if (diff === 0) {
      headlineSentence = `Holding steady at ${current} ${metricUnit} across ${primaryMeasurements.length} readings.`;
    } else {
      const window = spanDays >= 1 ? ` since your first reading ${spanDays} days ago` : " since your first reading";
      headlineSentence = `${diff > 0 ? "Up" : "Down"} ${change} ${metricUnit}${window}.`;
    }
  }

  // Records for Records section
  const recentRecords: RecentRecordSummary[] = context ? getRecentRecords(context.sessions, 3) : [];

  // Photos info
  const progressPhotosOnly = (context?.photos ?? []).filter((p) => p.kind !== "workout");
  const latestPhotoDate = progressPhotosOnly[0]?.date || null;

  return (
    <Screen style={styles.root} contentContainerStyle={styles.content}>
      {/* 1. Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Compass</Text>
          <Text style={styles.headerSubtitle}>This week</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share week summary"
          onPress={() => router.push("/share?type=week" as never)}
          hitSlop={8}
        >
          <Text style={styles.actionText}>Share</Text>
        </Pressable>
      </View>

      {/* 2. Headline / goal card */}
      <TabTourBanner tab="compass" accentColor={Q.accent.brass} />
      <Pressable
        style={styles.headlineSection}
        accessibilityRole="button"
        accessibilityLabel={context?.northStar ? "Edit North Star goal" : "Set your North Star"}
        onPress={() => setGoalEditorVisible(true)}
      >
        <View style={styles.headlineTitleRow}>
          <Text style={styles.headlineTitle}>
            {context?.northStar?.title
              ? northStarProgress(context.northStar, measurements)?.headline ?? context.northStar.title
              : "Set your North Star"}
          </Text>
          {context?.northStar ? (
            <Text style={styles.actionText}>Edit</Text>
          ) : null}
        </View>
        {northStar ? <Text style={styles.headlineMeta}>{northStar.title}</Text> : null}
        <Text style={styles.headlineSentence}>{headlineSentence}</Text>
        {northStar?.baseline !== undefined && northStar?.targetValue !== undefined ? (
          <Text style={styles.headlineMeta}>
            {`Start ${northStar.baseline} ${goalUnit} · target ${northStar.targetValue} ${goalUnit}`}
          </Text>
        ) : null}
        {/* Brass progress line with target tick, only when both ends are real */}
        {progressRatio !== null ? (
          <View
            style={styles.progressTrack}
            accessibilityRole="progressbar"
            accessibilityLabel="Goal progress"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progressRatio * 100) }}
          >
            <View
              style={[
                styles.progressBar,
                { width: `${Math.round(progressRatio * 100)}%` },
              ]}
            />
            <View style={styles.progressTick} />
          </View>
        ) : null}
        {context && northStar?.metric && northStar.targetValue !== undefined ? (() => {
          const proj = buildTrajectoryProjection(
            primaryMeasurements.map((m) => ({
              date: (m.date ?? m.timestamp).slice(0, 10),
              value: measurementValueIn(m, goalUnit) ?? m.value,
            })),
            northStar.targetValue,
            northStar.metric,
          );
          return proj.canProject ? (
            <Text style={styles.headlineMeta}>
              {proj.fastEtaDays
                ? `Estimate: pace ~${Math.abs(proj.fastSlopePerWeek ?? 0)} ${goalUnit}/wk (${proj.fastEtaDays}d at current pace).`
                : `Estimate: pace ~${Math.abs(proj.fastSlopePerWeek ?? 0)} ${goalUnit}/wk.`}
            </Text>
          ) : (
            <Text style={styles.headlineMeta}>{proj.reason}</Text>
          );
        })() : null}
      </Pressable>

      {/* 2b. Targets & Experiments + Cold start + You vs you + Patterns + Week + Story */}
      {context ? (() => {
        const cold = selectColdStartState(daysSinceFirstActivity(context));
        const yvy = buildYouVsYou({ ctx: context, weeksAgo: compareWeeksAgo, startSnapshot, moods });
        const patterns = buildPatterns({ ctx: context, targets });
        const yourWeek = buildYourWeek({ ctx: context, targets });
        const story = buildYourStory({
          events: context.events,
          pinnedNotes,
          sessions: context.sessions,
          photos: context.photos,
          northStar: context.northStar,
          weightUnit: context.weightUnit,
        });
        return (
          <>
            {cold.phase === "building" ? (
              <View style={styles.consistencyBlock}>
                <Text style={styles.blockLabel}>
                  {`Building your baseline: day ${cold.dayNumber} of 14`}
                </Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressBar, { width: `${Math.round(cold.progressRatio * 100)}%` }]} />
                </View>
                <Text style={styles.blockCaption}>
                  You vs you unlocks after 14 days of logging.
                </Text>
              </View>
            ) : null}

            <TargetsAndExperimentsSection
              targets={targets}
              experiments={experiments}
              today={context.today}
              onPressTarget={(key) => router.push(`/target/${key}` as never)}
              onNewExperiment={() => router.push("/experiment/new" as never)}
              onEndEarly={(exp) => {
                void finishExperiment(exp.id, context.today, "too-early").then(() => loadData());
              }}
              onAdoptExperiment={(exp) => {
                void (async () => {
                  if (exp.targetKey !== "supplement" && typeof exp.to === "number") {
                    await updateTargetValue(exp.targetKey as TargetKey, exp.to);
                  }
                  await resolveExperiment(exp.id, "adopted");
                  await loadData();
                })();
              }}
              onRevertExperiment={(exp) => {
                void resolveExperiment(exp.id, "reverted").then(() => loadData());
              }}
              onRerunExperiment={(exp) => {
                void (async () => {
                  await resolveExperiment(exp.id, "rerun");
                  router.push(`/experiment/new?target=${exp.targetKey}&days=${Math.max(21, exp.plannedDays + 7)}` as never);
                })();
              }}
            />

            {cold.phase !== "building" ? (
              <YouVsYouSection
                model={yvy}
                weeksAgo={compareWeeksAgo}
                onSelectWeeks={setCompareWeeksAgo}
              />
            ) : null}

            <PatternsSection
              patterns={patterns}
              onTryPattern={(p) =>
                router.push(`/experiment/new?target=${p.tryTarget}&watch=${p.watch}&days=14` as never)
              }
            />

            <YourWeekSection
              model={yourWeek}
              onShare={() => router.push("/share?type=week" as never)}
            />

            <YourStorySection entries={story} />
          </>
        );
      })() : null}

      {/* 3. Actions (findings, top 3 with evidence and one action) */}
      {findings.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Actions</Text>
          <View style={styles.findingsList}>
            {findings.map((f) => (
              <View key={f.id} style={styles.findingCard}>
                <Text style={styles.findingSentence}>{f.sentence}</Text>
                <Text style={styles.findingEvidence}>{f.evidence}</Text>
                <View style={styles.findingActions}>
                  {f.action ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={f.action.label}
                      onPress={() => router.push(f.action!.route as any)}
                      hitSlop={8}
                    >
                      <Text style={styles.actionText}>{f.action.label}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss finding"
                    onPress={() => handleDismissFinding(f.id)}
                    hitSlop={8}
                  >
                    <Text style={styles.dismissText}>Dismiss</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* 4. Numbers */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionLabel}>Trends</Text>
          <View style={styles.periodTabs}>
            {(["7d", "30d", "90d", "all"] as const).map((p) => {
              const isSelected = period === p;
              const tabLabel =
                p === "7d" ? "7D" : p === "30d" ? "30D" : p === "90d" ? "90D" : "All";
              return (
                <Pressable
                  key={p}
                  accessibilityRole="tab"
                  accessibilityLabel={tabLabel}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setPeriod(p)}
                  hitSlop={8}
                >
                  <Text
                    style={[
                      styles.periodTabText,
                      isSelected && styles.periodTabTextSelected,
                    ]}
                  >
                    {tabLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {context ? (
          (() => {
            const archetype = computeTrainingArchetype(context);
            // Cross-domain visual comparisons (Sleep vs Volume, Hydration vs Volume)
            const shortSleepVol: number[] = [];
            const fullSleepVol: number[] = [];
            const lowWaterVol: number[] = [];
            const highWaterVol: number[] = [];
            for (const s of context.sessions) {
              if (!s.endedAt || !s.date) continue;
              const vol = sessionVolumeKg(s);
              if (vol <= 0) continue;
              const act = context.dailyActivities[s.date];
              const sleepHrs = (act?.sleep ?? []).reduce((sum, sl) => {
                if (!sl.endedAt) return sum;
                return sum + (new Date(sl.endedAt).getTime() - new Date(sl.startedAt).getTime()) / 3_600_000;
              }, 0);
              if (sleepHrs > 0) {
                if (sleepHrs < 6.5) shortSleepVol.push(vol);
                else if (sleepHrs >= 7.5) fullSleepVol.push(vol);
              }
              const waterMl = (act?.water ?? []).reduce((sum, w) => sum + (w.amountMl ?? 0), 0);
              if (waterMl > 0) {
                if (waterMl < 1800) lowWaterVol.push(vol);
                else if (waterMl >= 2500) highWaterVol.push(vol);
              }
            }
            const avg = (arr: number[]) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);
            const hasSleepPair = shortSleepVol.length >= 2 && fullSleepVol.length >= 2;
            const hasWaterPair = lowWaterVol.length >= 2 && highWaterVol.length >= 2;
            const shortAvg = avg(shortSleepVol);
            const fullAvg = avg(fullSleepVol);
            const lowWAvg = avg(lowWaterVol);
            const highWAvg = avg(highWaterVol);
            const maxS = Math.max(1, shortAvg, fullAvg);
            const maxW = Math.max(1, lowWAvg, highWAvg);

            // Adaptive TDEE & Weekend vs Weekday intake drift
            const intakesByDay = new Map<string, number>();
            for (const ev of context.events) {
              if (ev.type !== "meal.logged") continue;
              const dKey = dateKeyFromTimestamp(ev.timestamp);
              const kcal = Number(ev.payload?.calories ?? 0);
              if (dKey && kcal > 0) intakesByDay.set(dKey, (intakesByDay.get(dKey) ?? 0) + kcal);
            }
            const tdee = computeAdaptiveTdee({
              intakes: Array.from(intakesByDay.entries()).map(([key, kcal]) => ({ key, kcal })),
              weights: context.measurements
                .filter((m) => m.type === "weight")
                .map((m) => ({
                  key: (m.date ?? m.timestamp).slice(0, 10),
                  kg: m.unit === "lb" ? m.value * 0.45359237 : m.value,
                })),
            });
            const wdVals: number[] = [];
            const weVals: number[] = [];
            for (const [dKey, kcal] of intakesByDay.entries()) {
              if (kcal < 600) continue;
              const dow = new Date(`${dKey}T12:00:00`).getDay();
              if (dow === 0 || dow === 6) weVals.push(kcal);
              else wdVals.push(kcal);
            }
            const wdAvg = avg(wdVals);
            const weAvg = avg(weVals);
            const maxCal = Math.max(1, wdAvg, weAvg);

            // Recent timestamped changes feeding Compass
            const changeEvents = context.events
              .filter(
                (ev) =>
                  ev.type === "plan.created" ||
                  ev.type === "plan.activated" ||
                  ev.type === "plan.day.edited" ||
                  ev.type === "target.changed" ||
                  ev.type === "phase.created" ||
                  ev.type === "phase.ended" ||
                  ev.type === "northstar.changed",
              )
              .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
              .slice(0, 5);

            return (
              <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Q.color.line, marginBottom: 8, gap: 12 }}>
                <View>
                  <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.color.mute }}>
                    {`Pattern · ${archetype.label}`}
                  </Text>
                  <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 14, color: Q.color.ink, marginTop: 4, lineHeight: 20 }}>
                    {archetype.summary}
                  </Text>
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.color.mute }}>
                    {tdee.ready
                      ? `Adaptive maintenance · ${tdee.maintenanceKcal.toLocaleString()} kcal/day`
                      : `Adaptive maintenance calibrating · ${tdee.loggedDays}/10 food days, ${tdee.weighIns}/6 weigh-ins`}
                  </Text>
                  {!tdee.ready ? (
                    <View style={{ height: 4, backgroundColor: Q.color.line, borderRadius: 2 }}>
                      <View
                        style={{
                          height: 4,
                          width: `${Math.min(100, Math.round((tdee.loggedDays / 10) * 60 + (tdee.weighIns / 6) * 40))}%`,
                          backgroundColor: Q.accent.sage,
                          borderRadius: 2,
                        }}
                      />
                    </View>
                  ) : null}
                </View>

                {wdVals.length >= 2 && weVals.length >= 1 ? (
                  <View style={{ gap: 4 }}>
                    <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.color.mute }}>
                      {`Weekday vs weekend intake (${wdAvg} kcal · ${weAvg} kcal)`}
                    </Text>
                    <View style={{ height: 4, backgroundColor: Q.color.line, borderRadius: 2 }}>
                      <View style={{ height: 4, width: `${Math.round((wdAvg / maxCal) * 100)}%`, backgroundColor: Q.accent.sage, borderRadius: 2, opacity: 0.6 }} />
                    </View>
                    <View style={{ height: 4, backgroundColor: Q.color.line, borderRadius: 2 }}>
                      <View style={{ height: 4, width: `${Math.round((weAvg / maxCal) * 100)}%`, backgroundColor: Q.accent.sage, borderRadius: 2 }} />
                    </View>
                  </View>
                ) : null}

                {hasSleepPair ? (
                  <View style={{ gap: 4 }}>
                    <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.color.mute }}>
                      {`Sleep vs volume (<6.5h: ${shortAvg} kg · 7.5h+: ${fullAvg} kg)`}
                    </Text>
                    <View style={{ height: 4, backgroundColor: Q.color.line, borderRadius: 2 }}>
                      <View style={{ height: 4, width: `${Math.round((shortAvg / maxS) * 100)}%`, backgroundColor: Q.accent.orchid, borderRadius: 2, opacity: 0.5 }} />
                    </View>
                    <View style={{ height: 4, backgroundColor: Q.color.line, borderRadius: 2 }}>
                      <View style={{ height: 4, width: `${Math.round((fullAvg / maxS) * 100)}%`, backgroundColor: Q.accent.orchid, borderRadius: 2 }} />
                    </View>
                  </View>
                ) : null}

                {hasWaterPair ? (
                  <View style={{ gap: 4 }}>
                    <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.color.mute }}>
                      {`Hydration vs volume (<1.8L: ${lowWAvg} kg · 2.5L+: ${highWAvg} kg)`}
                    </Text>
                    <View style={{ height: 4, backgroundColor: Q.color.line, borderRadius: 2 }}>
                      <View style={{ height: 4, width: `${Math.round((lowWAvg / maxW) * 100)}%`, backgroundColor: Q.accent.cyan, borderRadius: 2, opacity: 0.5 }} />
                    </View>
                    <View style={{ height: 4, backgroundColor: Q.color.line, borderRadius: 2 }}>
                      <View style={{ height: 4, width: `${Math.round((highWAvg / maxW) * 100)}%`, backgroundColor: Q.accent.cyan, borderRadius: 2 }} />
                    </View>
                  </View>
                ) : null}

                {pinnedNotes.length > 0 ? (
                  <View style={{ gap: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: Q.color.line }}>
                    <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.accent.brass }}>
                      Pinned thoughts from Journal
                    </Text>
                    {pinnedNotes.slice(0, 3).map((note) => (
                      <Text
                        key={note.id}
                        style={{ fontFamily: Q.font.sansRegular, fontSize: 13, color: Q.color.ink, lineHeight: 19 }}
                        numberOfLines={2}
                      >
                        {`${note.timestamp.slice(0, 10)} · ${note.text}`}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {changeEvents.length > 0 ? (
                  <View style={{ gap: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: Q.color.line }}>
                    <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.color.mute }}>
                      Recent timestamped changes
                    </Text>
                    {changeEvents.map((ev) => (
                      <Text
                        key={ev.id}
                        style={{ fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.color.mute }}
                      >
                        {`${ev.timestamp.slice(0, 10)} · ${ev.type.replace(/\./g, " ")}`}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })()
        ) : null}

        {periodStats ? (
          <View style={styles.numbersTable}>
            {/* Sessions */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sessions: ${periodStats.sessions.formatted}`}
              onPress={() => {
                if (!context) return;
                setActiveChartMetric({
                  title: "Sessions per week",
                  subtitle: periodLabel,
                  accent: Q.accent.ember,
                  unit: "sessions",
                  points: weeklySessionPoints(context.sessions, context.today, period),
                });
              }}
              style={styles.numberRow}
            >
              <Text style={styles.numberLabel}>Sessions</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.sessions.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.sessions.diffText}</Text>
              </View>
            </Pressable>

            {/* Volume */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Volume: ${periodStats.volume.formatted}`}
              onPress={() => {
                if (!context) return;
                const unit = context.weightUnit;
                setActiveChartMetric({
                  title: "Volume per week",
                  subtitle: periodLabel,
                  accent: Q.accent.ember,
                  unit,
                  points: weeklyVolumePoints(context.sessions, context.today, period, unit),
                });
              }}
              style={styles.numberRow}
            >
              <Text style={styles.numberLabel}>Volume</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.volume.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.volume.diffText}</Text>
              </View>
            </Pressable>

            {/* Time in gym — a total, with no chart behind it */}
            <View style={styles.numberRow}>
              <Text style={styles.numberLabel}>Time in the gym</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.timeInGym.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.timeInGym.diffText}</Text>
              </View>
            </View>

            {/* Average session length — a summary, with no chart behind it */}
            <View style={styles.numberRow}>
              <Text style={styles.numberLabel}>Average session length</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.avgSessionLength.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.avgSessionLength.diffText}</Text>
              </View>
            </View>

            {/* Average protein */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Average protein: ${periodStats.avgProtein.formatted}`}
              onPress={() => {
                const points: ChartDataPoint[] = [];
                for (const [date, act] of Object.entries(context?.dailyActivities || {})) {
                  let p = 0;
                  for (const m of act.meals || []) p += m.protein || 0;
                  if (p > 0) points.push({ date, value: p });
                }
                points.sort((a, b) => a.date.localeCompare(b.date));
                setActiveChartMetric({
                  title: "Daily protein",
                  subtitle: periodLabel,
                  accent: Q.accent.sage,
                  unit: "g",
                  target: context?.proteinTarget,
                  points: context
                    ? withinPeriod(points, context.today, period)
                    : points,
                });
              }}
              style={styles.numberRow}
            >
              <Text style={styles.numberLabel}>Average protein</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.avgProtein.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.avgProtein.diffText}</Text>
              </View>
            </Pressable>

            {/* Average sleep */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Average sleep: ${periodStats.avgSleep.formatted}`}
              onPress={() => {
                const points: ChartDataPoint[] = [];
                for (const [date, act] of Object.entries(context?.dailyActivities || {})) {
                  let min = 0;
                  for (const sl of act.sleep || []) {
                    if (sl.startedAt && sl.endedAt) {
                      min += (new Date(sl.endedAt).getTime() - new Date(sl.startedAt).getTime()) / 60_000;
                    }
                  }
                  if (min > 0) points.push({ date, value: Number((min / 60).toFixed(1)) });
                }
                points.sort((a, b) => a.date.localeCompare(b.date));
                setActiveChartMetric({
                  title: "Sleep duration",
                  subtitle: periodLabel,
                  accent: Q.accent.orchid,
                  unit: "h",
                  points: context
                    ? withinPeriod(points, context.today, period)
                    : points,
                });
              }}
              style={styles.numberRow}
            >
              <Text style={styles.numberLabel}>Average sleep</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.avgSleep.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.avgSleep.diffText}</Text>
              </View>
            </Pressable>

            {/* Average steps */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Average steps: ${periodStats.avgSteps.formatted}`}
              onPress={() => {
                const points: ChartDataPoint[] = [];
                for (const [date, st] of Object.entries(context?.steps || {})) {
                  if (typeof st === "number" && st > 0) {
                    points.push({ date, value: st });
                  }
                }
                points.sort((a, b) => a.date.localeCompare(b.date));
                setActiveChartMetric({
                  title: "Daily steps",
                  subtitle: periodLabel,
                  accent: Q.accent.periwinkle,
                  unit: "steps",
                  points: context
                    ? withinPeriod(points, context.today, period)
                    : points,
                });
              }}
              style={styles.numberRow}
            >
              <Text style={styles.numberLabel}>Average steps</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.avgSteps.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.avgSteps.diffText}</Text>
              </View>
            </Pressable>

            {/* Calorie adherence — a share of logged days, so it waits for 7 */}
            {(periodStats.calorieAdherence.n ?? 0) >= 7 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Calorie adherence: ${periodStats.calorieAdherence.formatted}`}
                onPress={() => {
                  if (!context) return;
                  const points: ChartDataPoint[] = [];
                  for (const [date, act] of Object.entries(context.dailyActivities || {})) {
                    let kcal = 0;
                    for (const m of act.meals || []) kcal += m.calories || 0;
                    if (kcal > 0) points.push({ date, value: kcal });
                  }
                  points.sort((a, b) => a.date.localeCompare(b.date));
                  setActiveChartMetric({
                    title: "Daily calories",
                    subtitle: periodLabel,
                    accent: Q.accent.sage,
                    unit: "kcal",
                    target: context.calorieTarget,
                    points: withinPeriod(points, context.today, period),
                  });
                }}
                style={styles.numberRow}
              >
                <Text style={styles.numberLabel}>Calorie adherence</Text>
                <View style={styles.numberRight}>
                  <Text style={styles.numberValue}>{periodStats.calorieAdherence.formatted}</Text>
                  <Text style={styles.numberDiff}>{periodStats.calorieAdherence.diffText}</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {monthlies.filter((m) => m.workouts > 0).length > 0 ? (
          <View style={styles.monthlyBlock}>
            <MonthlySummaryCard summaries={monthlies.filter((m) => m.workouts > 0)} />
          </View>
        ) : null}
      </View>

      {/* 5. What changed */}
      {markers.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>What changed</Text>
          <View style={styles.timelineList}>
            {markers.map((marker) => (
              <Pressable
                key={marker.id}
                accessibilityRole="button"
                accessibilityLabel={`${marker.title}, ${marker.date}: ${marker.summary}`}
                onPress={() => {
                  if (context) {
                    const era = buildEraComparison(marker, context, markers);
                    setSelectedEraComparison(era);
                  }
                }}
                style={styles.timelineItem}
              >
                <View style={styles.markerDot} />
                <View style={styles.markerBody}>
                  <View style={styles.markerHeader}>
                    <Text style={styles.markerTitle}>{marker.title}</Text>
                    <Text style={styles.markerDate}>{marker.date}</Text>
                  </View>
                  <Text style={styles.markerSummary}>{marker.summary}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* 6. Body */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionLabel}>Body</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log body entry"
            onPress={() => setBodySheetVisible(true)}
            hitSlop={8}
          >
            <Text style={styles.actionText}>Log</Text>
          </Pressable>
        </View>

        <View style={styles.numbersTable}>
          {/* Body rows - one per measured type */}
          {bodyRows.length > 0 ? (
            bodyRows.map((row) => {
              const latest = row.points[row.points.length - 1];
              const first = row.points[0];
              const delta = latest.value - first.value;

              return (
                <Pressable
                  key={row.type}
                  accessibilityRole="button"
                  accessibilityLabel={`${row.label}: ${latest.value} ${row.unit}, ${row.points.length} readings`}
                  onPress={() =>
                    setActiveChartMetric({
                      title: `${row.label} over time`,
                      subtitle:
                        row.points.length === 1
                          ? "1 reading"
                          : `${row.points.length} readings`,
                      accent: Q.accent.brass,
                      unit: row.unit,
                      points: row.points,
                    })
                  }
                  style={styles.numberRow}
                >
                  <Text style={styles.numberLabel}>{row.label}</Text>
                  <View style={styles.numberRight}>
                    <Text style={styles.numberValue}>
                      {latest.value} {row.unit}
                    </Text>
                    {row.points.length > 1 ? (
                      <Text style={styles.numberDiff}>
                        {delta > 0 ? "+" : ""}
                        {delta.toFixed(1)} {row.unit} vs first
                      </Text>
                    ) : (
                      <Text style={styles.numberDiff}>
                        one more reading shows the trend
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })
          ) : (
            <View style={styles.numberRow}>
              <Text style={styles.numberLabel}>No measurements yet</Text>
              <Text style={styles.numberDiff}>Tap Log to add one</Text>
            </View>
          )}

          {/* North Star prompt row */}
          {bodyRows.length > 0 &&
            !context?.northStar && (
              <View style={styles.numberRow}>
                <Text style={styles.numberLabel}>Set your North Star</Text>
                <Text style={styles.numberDiff}>Set goal</Text>
              </View>
            )}

          {/* Photos row */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Photos: ${progressPhotosOnly.length}`}
            onPress={async () => {
              const ok = await authenticatePhotoAccess();
              if (ok) {
                setPhotoTimelineVisible(true);
              }
            }}
            style={styles.numberRow}
          >
            <Text style={styles.numberLabel}>Photos</Text>
            <View style={styles.numberRight}>
              <Text style={styles.numberValue}>{progressPhotosOnly.length}</Text>
              {latestPhotoDate ? (
                <Text style={styles.numberDiff}>Latest {latestPhotoDate}</Text>
              ) : null}
            </View>
          </Pressable>
        </View>
      </View>

      {/* 7. Records */}
      {recentRecords.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>Records</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="View all records"
              onPress={() => setRecordsViewVisible(true)}
              hitSlop={8}
            >
              <Text style={styles.actionText}>All records</Text>
            </Pressable>
          </View>

          <View style={styles.numbersTable}>
            {recentRecords.map((pr: RecentRecordSummary, index: number) => (
              <View key={`${pr.exerciseId}-${index}`} style={styles.numberRow}>
                <Text style={styles.numberLabel}>{pr.exerciseName || pr.exerciseId}</Text>
                <View style={styles.numberRight}>
                  <Text style={styles.numberValue}>
                    {pr.weight} {pr.unit} × {pr.reps}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Goal editor, opened from the headline's Edit affordance */}
      {context?.northStar ? (
        <NorthStarEditorSheet
          visible={goalEditorVisible}
          initial={context.northStar}
          onSaved={() => {
            setGoalEditorVisible(false);
            void loadData();
          }}
          onClose={() => setGoalEditorVisible(false)}
        />
      ) : null}

      {/* Body Sheet Modal */}
      <BodySheet
        visible={bodySheetVisible}
        weightUnit={context?.weightUnit}
        onClose={() => setBodySheetVisible(false)}
        onMeasurementSaved={() => void loadData()}
        onPhotoSaved={() => void loadData()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 64,
  },
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 24,
  },
  headerTitle: {
    fontFamily: Q.font.displayMedium,
    fontSize: 28,
    lineHeight: 32,
    color: Q.accent.brass,
  },
  headerSubtitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  headlineSection: {
    marginBottom: 28,
  },
  headlineTitleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
  },
  headlineTitle: {
    fontFamily: Q.font.displayMedium,
    fontSize: 22,
    lineHeight: 26,
    color: Q.color.ink,
    flexShrink: 1,
  },
  headlineSentence: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    marginTop: 6,
    marginBottom: 12,
  },
  headlineMeta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: -8,
    marginBottom: 12,
  },
  progressTrack: {
    height: 3,
    backgroundColor: Q.color.line,
    borderRadius: 1.5,
    position: "relative",
  },
  progressBar: {
    height: 3,
    backgroundColor: Q.accent.brass,
    borderRadius: 1.5,
  },
  progressTick: {
    position: "absolute",
    right: 0,
    top: -3,
    width: 2,
    height: 9,
    backgroundColor: Q.color.ink,
  },
  section: {
    marginBottom: 32,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionLabel: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
  },
  actionText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.ink,
  },
  findingsList: {
    gap: 16,
    marginTop: 8,
  },
  findingCard: {
    borderBottomWidth: 1,
    borderColor: Q.color.line,
    paddingBottom: 12,
  },
  findingSentence: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: Q.color.ink,
    fontWeight: "500",
  },
  findingEvidence: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 4,
  },
  findingActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 8,
  },
  dismissText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  periodTabs: {
    flexDirection: "row",
    gap: 12,
  },
  periodTabText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  periodTabTextSelected: {
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
    fontWeight: "500",
  },
  numbersTable: {
    marginTop: 4,
  },
  consistencyBlock: {
    marginTop: 24,
  },
  blockLabel: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.ink,
    fontWeight: "500",
  },
  blockCaption: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 2,
  },
  heatmapWrap: {
    marginTop: 12,
  },
  monthlyBlock: {
    marginTop: 24,
  },
  numberRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
  },
  numberLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
  },
  numberRight: {
    alignItems: "flex-end",
  },
  numberValue: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.ink,
    fontWeight: "500",
  },
  numberDiff: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 2,
  },
  timelineList: {
    borderLeftWidth: 1,
    borderLeftColor: Q.color.line,
    paddingLeft: 16,
    marginLeft: 6,
    marginTop: 12,
    gap: 20,
  },
  timelineItem: {
    position: "relative",
  },
  markerDot: {
    position: "absolute",
    left: -20,
    top: 4,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: Q.accent.brass,
  },
  markerBody: {},
  markerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  markerTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
    fontWeight: "500",
  },
  markerDate: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  markerSummary: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 2,
  },
  emptyContainer: {
    flex: 1,
    paddingTop: 80,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 15,
    color: Q.color.mute,
    textAlign: "center",
  },
});
