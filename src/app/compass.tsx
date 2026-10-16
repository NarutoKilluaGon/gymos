import React, { useCallback, useState } from "react";
import {
  Pressable,
  ScrollView,
  Share,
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
import { EraView } from "@/components/compass/era-view";
import { PhotoTimelineView } from "@/components/compass/photo-compare";
import { BodySheet } from "@/components/quick-add/body-sheet";
import { RecordsView, getRecentRecords, type RecentRecordSummary } from "@/components/workouts/records-view";
import { fromKg } from "@/services/forge/load";

export default function CompassScreen() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<CompassDataContext | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [period, setPeriod] = useState<CompassPeriod>("7d");
  const [bodySheetVisible, setBodySheetVisible] = useState(false);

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
      const res = await getCompassFindings();
      setContext(res.context);
      setFindings(res.findings);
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

  const handleShareWeek = async () => {
    const findingText = findings[0] ? `\nFinding: ${findings[0].sentence}` : "";
    const message = `GymOS · Compass (This week)\nSessions: ${periodStats?.sessions.formatted ?? "0"}\nVolume: ${periodStats?.volume.formatted ?? "0"}${findingText}`;
    try {
      await Share.share({
        message,
        title: "GymOS Week in Review",
      });
    } catch {
      // User cancelled
    }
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
  const isEmpty = !loading && finishedSessionsCount < 3 && !hasMeals;

  if (isEmpty) {
    return (
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Compass</Text>
          <Text style={styles.headerSubtitle}>This week</Text>
        </View>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>
            Compass starts working after a few days of logging.
          </Text>
        </View>
      </View>
    );
  }

  const periodStats: CompassPeriodStats | null = context
    ? computeCompassStats(context, period)
    : null;

  const markers: ChangeMarker[] = context ? extractChangeMarkers(context) : [];

  // Headline calculations
  const measurements = context?.measurements ?? [];
  const waistMeasurements = measurements
    .filter((m) => m.type === "waist" && m.value > 0)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const weightMeasurements = measurements
    .filter((m) => m.type === "weight" && m.value > 0)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  // Determine headline status
  let headlineSentence = "";
  let progressRatio = 0.5;

  const primaryMeasurements = waistMeasurements.length >= 2 ? waistMeasurements : weightMeasurements;
  const metricName = waistMeasurements.length >= 2 ? "waist" : "weight";
  const metricUnit = waistMeasurements.length >= 2 ? (context?.lengthUnit || "in") : (context?.weightUnit || "lb");

  if (primaryMeasurements.length < 4) {
    const missing = 4 - primaryMeasurements.length;
    headlineSentence = `Needs ${missing} more ${metricName} measurement${missing === 1 ? "" : "s"} to estimate pace.`;
  } else {
    const first = primaryMeasurements[0];
    const last = primaryMeasurements[primaryMeasurements.length - 1];
    const spanDays =
      (new Date(last.timestamp).getTime() - new Date(first.timestamp).getTime()) /
      86_400_000;

    if (spanDays < 21) {
      headlineSentence = `Needs measurements over 21 days to estimate pace.`;
    } else {
      const diff = last.value - first.value;
      const weeks = spanDays / 7;
      const pacePerWeek = diff / weeks;
      const estWeeks = Math.abs(Math.round(diff !== 0 ? 5 / Math.abs(pacePerWeek) : 10));
      headlineSentence = `About ${estWeeks} weeks at this pace (estimate).`;
      progressRatio = Math.min(1, Math.max(0.1, primaryMeasurements.length / 10));
    }
  }

  // Records for Records section
  const recentRecords: RecentRecordSummary[] = context ? getRecentRecords(context.sessions, 3) : [];

  // Photos info
  const progressPhotosOnly = (context?.photos ?? []).filter((p) => p.kind !== "workout");
  const latestPhotoDate = progressPhotosOnly[0]?.date || null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {/* 1. Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Compass</Text>
          <Text style={styles.headerSubtitle}>This week</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share week summary"
          onPress={handleShareWeek}
          hitSlop={8}
        >
          <Text style={styles.actionText}>Share</Text>
        </Pressable>
      </View>

      {/* 2. Headline */}
      <View style={styles.headlineSection}>
        <Text style={styles.headlineTitle}>
          {context?.northStar?.title || "Reach target fitness"}
        </Text>
        <Text style={styles.headlineSentence}>{headlineSentence}</Text>
        {/* Brass progress line with target tick */}
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressBar,
              { width: `${Math.round(progressRatio * 100)}%` },
            ]}
          />
          <View style={styles.progressTick} />
        </View>
      </View>

      {/* 3. This week (Findings) */}
      {findings.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>This week</Text>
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
          <Text style={styles.sectionLabel}>Numbers</Text>
          <View style={styles.periodTabs}>
            {(["7d", "30d", "all"] as const).map((p) => {
              const isSelected = period === p;
              const tabLabel = p === "7d" ? "7D" : p === "30d" ? "30D" : "All";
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

        {periodStats ? (
          <View style={styles.numbersTable}>
            {/* Sessions */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sessions: ${periodStats.sessions.formatted}`}
              onPress={() => {
                const points = (context?.sessions || []).slice(0, 15).map((s) => ({
                  date: s.date || "",
                  value: 1,
                }));
                setActiveChartMetric({
                  title: "Sessions",
                  accent: Q.accent.ember,
                  unit: "sessions",
                  points,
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
                const points = (context?.sessions || []).slice(0, 15).map((s) => ({
                  date: s.date || "",
                  value: Math.round(fromKg((s as any).volumeKg || 0, context?.weightUnit || "lb")),
                }));
                setActiveChartMetric({
                  title: "Volume",
                  accent: Q.accent.ember,
                  unit: context?.weightUnit || "lb",
                  points,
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

            {/* Time in gym */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Time in gym: ${periodStats.timeInGym.formatted}`}
              style={styles.numberRow}
            >
              <Text style={styles.numberLabel}>Time in the gym</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.timeInGym.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.timeInGym.diffText}</Text>
              </View>
            </Pressable>

            {/* Average session length */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Average session length: ${periodStats.avgSessionLength.formatted}`}
              style={styles.numberRow}
            >
              <Text style={styles.numberLabel}>Average session length</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.avgSessionLength.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.avgSessionLength.diffText}</Text>
              </View>
            </Pressable>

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
                  accent: Q.accent.sage,
                  unit: "g",
                  target: context?.proteinTarget,
                  points,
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
                  accent: Q.accent.orchid,
                  unit: "h",
                  points,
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
                  accent: Q.accent.periwinkle,
                  unit: "steps",
                  points,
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

            {/* Days on target */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Days on target: ${periodStats.daysOnTarget.formatted}`}
              style={styles.numberRow}
            >
              <Text style={styles.numberLabel}>Days on target</Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>{periodStats.daysOnTarget.formatted}</Text>
                <Text style={styles.numberDiff}>{periodStats.daysOnTarget.diffText}</Text>
              </View>
            </Pressable>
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
          {/* Waist / Weight latest row */}
          {primaryMeasurements.length > 0 ? (
            <View style={styles.numberRow}>
              <Text style={styles.numberLabel}>
                {metricName.charAt(0).toUpperCase() + metricName.slice(1)}
              </Text>
              <View style={styles.numberRight}>
                <Text style={styles.numberValue}>
                  {primaryMeasurements[primaryMeasurements.length - 1].value} {metricUnit}
                </Text>
                {primaryMeasurements.length > 1 ? (
                  <Text style={styles.numberDiff}>
                    {primaryMeasurements[primaryMeasurements.length - 1].value -
                      primaryMeasurements[0].value >
                    0
                      ? "+"
                      : ""}
                    {(
                      primaryMeasurements[primaryMeasurements.length - 1].value -
                      primaryMeasurements[0].value
                    ).toFixed(1)}{" "}
                    since first entry
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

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

      {/* Body Sheet Modal */}
      <BodySheet
        visible={bodySheetVisible}
        weightUnit={context?.weightUnit}
        onClose={() => setBodySheetVisible(false)}
        onMeasurementSaved={() => void loadData()}
        onPhotoSaved={() => void loadData()}
      />
    </ScrollView>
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
  headlineTitle: {
    fontFamily: Q.font.displayMedium,
    fontSize: 22,
    lineHeight: 26,
    color: Q.color.ink,
  },
  headlineSentence: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    marginTop: 6,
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
