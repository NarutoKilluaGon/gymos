import { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  Search,
  Trophy,
  X,
} from "lucide-react-native";

import { CalendarSheet, ConfirmSheet } from "@/components/workouts/forge-sheets";
import { WeekStrip } from "@/components/ds/week-strip";
import { RecordsView } from "@/components/workouts/records-view";
import { Bar, FCard, Label, Pill, Seg, tap } from "@/components/workouts/forge-ui";
import { Font } from "@/constants/design";
import { F, FSerif } from "@/constants/forge-theme";
import { Q, alpha } from "@/constants/quiet";
import type { ForgeData } from "@/hooks/use-forge";
import { useTodayKey } from "@/hooks/use-today-key";
import { muscleBalance } from "@/services/forge/balance";
import { buildCalendarSummaryMap } from "@/services/forge/calendar";
import { historyGrid } from "@/services/forge/grid";
import { completedSessions, sessionDate } from "@/services/forge/history";
import { fromKg, round1, sessionVolumeKg, type WeightUnit } from "@/services/forge/load";
import { activePlan } from "@/services/forge/settings";
import { durationMs } from "@/services/forge/timing";
import { MONTH_SHORT } from "@/services/nourish/insights";
import type { WorkoutSession } from "@/types/gymos";
import { addDaysToKey, dateFromKey } from "@/utils/date";
import {
  displayName,
  formatDuration,
  formatNumber,
  formatWeight,
  plural,
} from "@/utils/format";
import { showUndoToast } from "@/utils/toast";

const VIEW_MODES: readonly { value: "list" | "grid"; label: string }[] = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
];

const RANGE_OPTIONS: readonly (7 | 30 | 90)[] = [7, 30, 90];

export function HistoryView({
  data,
  unit,
  onOpen,
  onDelete,
  onRestore,
}: {
  data: ForgeData;
  unit: WeightUnit;
  onOpen: (session: WorkoutSession) => void;
  onDelete?: (id: string) => Promise<boolean>;
  onRestore?: (session: WorkoutSession) => Promise<boolean>;
}) {
  const todayKey = useTodayKey();
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [displayLimit, setDisplayLimit] = useState(30);
  const [pendingDelete, setPendingDelete] = useState<WorkoutSession | null>(null);

  const plan = activePlan(data.settings) ?? undefined;
  const completed = useMemo(
    () => completedSessions(data.sessions),
    [data.sessions],
  );
  const recent = useMemo(() => [...completed].reverse(), [completed]);

  const summaryMap = useMemo(
    () => buildCalendarSummaryMap(data.sessions, data.cardio),
    [data.sessions, data.cardio],
  );

  const thisWeekCompletedDays = useMemo(() => {
    const days: number[] = [];
    const now = dateFromKey(todayKey);
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const thisMonKey = addDaysToKey(todayKey, diffToMonday);
    const thisSunKey = addDaysToKey(thisMonKey, 6);

    for (const s of completed) {
      const dKey = sessionDate(s);
      if (dKey >= thisMonKey && dKey <= thisSunKey) {
        const d = dateFromKey(dKey);
        const dayIdx = (d.getDay() + 6) % 7;
        if (!days.includes(dayIdx)) {
          days.push(dayIdx);
        }
      }
    }
    return days;
  }, [completed, todayKey]);

  const todayIndex = useMemo(() => {
    const now = dateFromKey(todayKey);
    return (now.getDay() + 6) % 7;
  }, [todayKey]);

  // 1. THIS WEEK SUMMARY HERO
  const thisWeekStats = useMemo(() => {
    const now = dateFromKey(todayKey);
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const thisMonKey = addDaysToKey(todayKey, diffToMonday);
    const prevMonKey = addDaysToKey(thisMonKey, -7);
    const prevSunKey = addDaysToKey(thisMonKey, -1);
    const thisSunKey = addDaysToKey(thisMonKey, 6);

    const thisWeek = completed.filter((s) => {
      const d = sessionDate(s);
      return d >= thisMonKey && d <= thisSunKey;
    });
    const lastWeek = completed.filter((s) => {
      const d = sessionDate(s);
      return d >= prevMonKey && d <= prevSunKey;
    });

    const thisVol = thisWeek.reduce((sum, s) => sum + sessionVolumeKg(s), 0);
    const lastVol = lastWeek.reduce((sum, s) => sum + sessionVolumeKg(s), 0);
    const thisPrs = thisWeek.reduce((sum, s) => sum + (s.prs?.length ?? 0), 0);
    const thisDuration = thisWeek.reduce((sum, s) => sum + durationMs(s, 0), 0);

    const deltaSessions = thisWeek.length - lastWeek.length;
    const deltaVol = fromKg(thisVol - lastVol, unit);

    return {
      sessionsCount: thisWeek.length,
      lastSessionsCount: lastWeek.length,
      deltaSessions,
      volume: fromKg(thisVol, unit),
      deltaVol,
      prsCount: thisPrs,
      durationMs: thisDuration,
    };
  }, [completed, todayKey, unit]);

  // 2. MUSCLE BALANCE
  const balance = useMemo(
    () => muscleBalance(data.sessions, data.catalog, rangeDays, new Date()),
    [data.sessions, data.catalog, rangeDays],
  );
  const hasBalance = balance.some((entry) => entry.sets > 0);

  // 3. PR FEED (most recent 8 records)
  const prFeed = useMemo(() => {
    const list: {
      session: WorkoutSession;
      exerciseName: string;
      weight: number;
      reps: number;
      unit: WeightUnit;
      dateKey: string;
    }[] = [];

    for (const session of recent) {
      if (!session.prs || session.prs.length === 0) continue;
      for (const pr of session.prs) {
        const exName =
          session.exercises.find((e) => e.exerciseId === pr.exerciseId)?.name ??
          data.catalog.find((c) => c.id === pr.exerciseId)?.name ??
          pr.exerciseId;
        list.push({
          session,
          exerciseName: exName,
          weight: pr.weight,
          reps: pr.reps,
          unit: pr.unit ?? unit,
          dateKey: sessionDate(session),
        });
      }
    }
    return list.slice(0, 8);
  }, [recent, data.catalog, unit]);

  // Filtered sessions based on Find query
  const visibleSessions = useMemo(() => {
    if (!findQuery.trim()) {
      return recent.slice(0, displayLimit);
    }
    const q = findQuery.toLowerCase().trim();
    return recent.filter((session) =>
      session.exercises.some((e) => e.name.toLowerCase().includes(q)),
    );
  }, [recent, findQuery, displayLimit]);

  // Helper to extract best set for a matching exercise
  const getExerciseBestSet = (session: WorkoutSession): string | null => {
    if (!findQuery.trim()) return null;
    const q = findQuery.toLowerCase().trim();
    const ex = session.exercises.find((e) => e.name.toLowerCase().includes(q));
    if (!ex) return null;
    const valid = ex.sets.filter(
      (st) => st.completed && !st.warmup && typeof st.weight === "number" && st.weight > 0,
    );
    if (valid.length === 0) return null;
    const best = [...valid].sort((a, b) => b.weight! * b.reps - a.weight! * a.reps)[0];
    return `${round1(fromKg(best.weight!, unit))} ${unit} × ${best.reps}`;
  };

  // 4. GROUPED WEEKS FOR WORKOUTS LIST
  const groupedWeeks = useMemo(() => {
    const now = dateFromKey(todayKey);
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const thisMonKey = addDaysToKey(todayKey, diffToMonday);
    const prevMonKey = addDaysToKey(thisMonKey, -7);

    const map = new Map<
      string,
      { title: string; totalVol: number; sessions: WorkoutSession[] }
    >();

    for (const session of visibleSessions) {
      const dKey = sessionDate(session);
      const d = dateFromKey(dKey);
      const sDayOfWeek = d.getDay();
      const sDiffToMonday = sDayOfWeek === 0 ? -6 : 1 - sDayOfWeek;
      const mondayKey = addDaysToKey(dKey, sDiffToMonday);
      const monDate = dateFromKey(mondayKey);
      const sunDate = dateFromKey(addDaysToKey(mondayKey, 6));

      let title: string;
      if (mondayKey === thisMonKey) {
        title = "This week";
      } else if (mondayKey === prevMonKey) {
        title = "Last week";
      } else {
        title = `${monDate.getDate()} ${MONTH_SHORT[monDate.getMonth()]} to ${sunDate.getDate()} ${MONTH_SHORT[sunDate.getMonth()]}`;
      }

      if (!map.has(mondayKey)) {
        map.set(mondayKey, { title, totalVol: 0, sessions: [] });
      }
      const weekEntry = map.get(mondayKey)!;
      weekEntry.sessions.push(session);
      weekEntry.totalVol += fromKg(sessionVolumeKg(session), unit);
    }

    return Array.from(map.values());
  }, [visibleSessions, todayKey, unit]);

  // 5. GRID DATA
  const grid = useMemo(() => historyGrid(data.sessions, unit, 10), [data.sessions, unit]);

  if (recent.length === 0) {
    return (
      <FCard>
        <Text style={s.meta}>
          Finish a workout and your history, records and balance show up here.
        </Text>
      </FCard>
    );
  }

  const handleDeleteWorkout = (session: WorkoutSession) => {
    if (!onDelete) return;
    setPendingDelete(session);
  };

  const confirmDeleteWorkout = () => {
    if (!onDelete || !pendingDelete) return;
    const session = pendingDelete;
    setPendingDelete(null);
    void onDelete(session.id).then((ok) => {
      if (ok) {
        showUndoToast({
          message: `${displayName(session.name)} deleted`,
          onUndo: () => {
            if (onRestore) void onRestore(session);
          },
        });
      }
    });
  };

  if (recordsOpen) {
    return (
      <RecordsView
        sessions={data.sessions}
        catalog={data.catalog}
        unit={unit}
        onBack={() => setRecordsOpen(false)}
      />
    );
  }

  return (
    <View style={s.root}>
      {/* 1. HEADER SENTENCE & ACTIONS */}
      <View style={s.headerSentenceRow}>
        <Text style={s.headerSentence}>
          {`${thisWeekStats.sessionsCount} session${thisWeekStats.sessionsCount === 1 ? "" : "s"} this week · ${formatNumber(Math.round(thisWeekStats.volume))} ${unit}`}
        </Text>
        <View style={s.headerActionLinks}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Find"
            onPress={() => setFindOpen((prev) => !prev)}
            hitSlop={8}
          >
            <Text style={[s.actionLinkText, findOpen && s.actionLinkActive]}>
              Find
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Records"
            onPress={() => setRecordsOpen(true)}
            hitSlop={8}
          >
            <Text style={s.actionLinkText}>Records</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Calendar"
            onPress={() => setCalendarOpen(true)}
            hitSlop={8}
          >
            <Text style={s.actionLinkText}>Calendar</Text>
          </Pressable>
        </View>
      </View>

      {/* TRAINING-DAYS WEEK STRIP */}
      <View style={s.weekStripContainer}>
        <WeekStrip
          completedDays={thisWeekCompletedDays}
          todayIndex={todayIndex}
          accentColor={Q.accent.ember}
        />
      </View>

      {/* INLINE FIND / SEARCH BOX */}
      {findOpen ? (
        <View style={s.searchBox}>
          <Search size={16} color={Q.color.mute} style={s.searchIcon} />
          <TextInput
            value={findQuery}
            onChangeText={setFindQuery}
            placeholder="Find exercises in history..."
            placeholderTextColor={Q.color.mute}
            style={s.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Find exercises in history"
          />
          {findQuery.length > 0 ? (
            <Pressable
              onPress={() => setFindQuery("")}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={16} color={Q.color.mute} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* HEADER CONTROLS: LIST / GRID SWITCH */}
      <View style={s.headerControls}>
        <View style={{ flex: 1 }}>
          <Seg
            options={VIEW_MODES}
            value={viewMode}
            onChange={(m) => setViewMode(m as "list" | "grid")}
          />
        </View>
      </View>

      {viewMode === "grid" ? (
        /* FULL-WIDTH SPREADSHEET GRID VIEW (FLAT) */
        <View style={s.gap}>
          <Text style={s.sectionTitle}>Best set by workout</Text>
          <View style={s.gridContainer}>
            {/* STICKY FIRST COLUMN: EXERCISES */}
            <View style={s.gridStickyCol}>
              <View style={[s.gridCellHead, s.gridStickyHead]}>
                <Text style={s.gridHeadText}>Exercise</Text>
              </View>
              {grid.rows.map((row) => (
                <View key={row.exerciseId} style={[s.gridCellRow, s.gridStickyCell]}>
                  <Text style={s.gridExerciseName} numberOfLines={2}>
                    {displayName(row.name)}
                  </Text>
                </View>
              ))}
            </View>

            {/* HORIZONTALLY SCROLLABLE SESSION COLUMNS */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View>
                {/* DATE HEADERS */}
                <View style={s.gridRow}>
                  {grid.columns.map((col) => (
                    <Pressable
                      key={col.session.id}
                      accessibilityRole="button"
                      accessibilityLabel={`View workout on ${col.label}`}
                      onPress={() => onOpen(col.session)}
                      style={[s.gridCellHead, s.gridColWidth]}
                    >
                      <Text style={s.gridHeadText}>{col.label}</Text>
                    </Pressable>
                  ))}
                </View>

                {/* CELLS BY EXERCISE */}
                {grid.rows.map((row) => (
                  <View key={row.exerciseId} style={s.gridRow}>
                    {row.cells.map((cell, cIdx) => {
                      const col = grid.columns[cIdx];
                      const isPr = col?.session.prs?.some(
                        (pr) => pr.exerciseId === row.exerciseId,
                      );

                      return (
                        <Pressable
                          key={col?.session.id ?? cIdx}
                          accessibilityRole="button"
                          accessibilityLabel={
                            cell ? `${row.name}: ${cell}${isPr ? " (PR)" : ""}` : "No set"
                          }
                          disabled={!col || !cell}
                          onPress={() => {
                            if (col) onOpen(col.session);
                          }}
                          style={[
                            s.gridCellRow,
                            s.gridColWidth,
                          ]}
                        >
                          <View style={s.gridCellContent}>
                            {isPr ? <View style={s.prDot} /> : null}
                            <Text
                              style={[
                                s.gridCellText,
                                isPr && s.gridCellTextPr,
                                !cell && s.gridCellEmpty,
                              ]}
                            >
                              {cell ?? "—"}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
          <Text style={s.meta}>
            Highlighted cells were records. Tap any cell to view session.
          </Text>
        </View>
      ) : (
        /* LIST VIEW */
        <>
          {/* 1. THIS WEEK SUMMARY HERO STRIP */}
          <View style={s.summaryCard}>
            <Text style={s.summaryEyebrow}>This week</Text>
            <View style={s.summaryGrid}>
              <View style={s.summaryMetric}>
                <Text style={s.metricValue}>{thisWeekStats.sessionsCount}</Text>
                <Text style={s.metricLabel}>
                  {plural(thisWeekStats.sessionsCount, "workout")}
                </Text>
                {thisWeekStats.lastSessionsCount > 0 ? (
                  <Text style={s.metricDelta}>
                    {thisWeekStats.deltaSessions >= 0
                      ? `+${thisWeekStats.deltaSessions} vs last wk`
                      : `${thisWeekStats.deltaSessions} vs last wk`}
                  </Text>
                ) : null}
              </View>

              <View style={s.summaryMetric}>
                <Text style={s.metricValue}>
                  {formatNumber(Math.round(thisWeekStats.volume))}
                </Text>
                <Text style={s.metricLabel}>{unit}</Text>
                {thisWeekStats.deltaVol !== 0 ? (
                  <Text style={s.metricDelta}>
                    {thisWeekStats.deltaVol >= 0
                      ? `+${Math.round(thisWeekStats.deltaVol)} ${unit}`
                      : `${Math.round(thisWeekStats.deltaVol)} ${unit}`}
                  </Text>
                ) : null}
              </View>

              <View style={s.summaryMetric}>
                <Text style={s.metricValue}>{thisWeekStats.prsCount}</Text>
                <Text style={s.metricLabel}>{plural(thisWeekStats.prsCount, "PR")}</Text>
              </View>

              <View style={s.summaryMetric}>
                <Text style={s.metricValue}>
                  {thisWeekStats.durationMs > 0
                    ? formatDuration(thisWeekStats.durationMs)
                    : "0m"}
                </Text>
                <Text style={s.metricLabel}>Active</Text>
              </View>
            </View>
          </View>

          {/* 2. MUSCLE BALANCE WITH RANGE CHIPS AND DRILL-DOWN */}
          {hasBalance ? (
            <View style={s.gap}>
              <View style={s.balanceHeader}>
                <Label>Muscle balance</Label>
                <View style={s.rangeChips}>
                  {RANGE_OPTIONS.map((days) => (
                    <Pill
                      key={days}
                      label={`${days}d`}
                      active={rangeDays === days}
                      onPress={() => setRangeDays(days)}
                    />
                  ))}
                </View>
              </View>

              {balance.map((entry) => {
                const isExpanded = expandedGroup === entry.group;
                const specificMuscles = Object.entries(entry.muscles).filter(
                  ([, count]) => count > 0,
                );

                return (
                  <View key={entry.group} style={s.balanceGroupItem}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${entry.group}: ${entry.sets} sets. Tap to toggle breakdown`}
                      onPress={() => {
                        tap();
                        setExpandedGroup(isExpanded ? null : entry.group);
                      }}
                      style={s.balRow}
                    >
                      <View style={s.balNameRow}>
                        <Text style={s.balName}>{entry.group}</Text>
                        {specificMuscles.length > 0 ? (
                          isExpanded ? (
                            <ChevronUp size={14} color={F.mute} />
                          ) : (
                            <ChevronDown size={14} color={F.dim} />
                          )
                        ) : null}
                      </View>
                      <View style={s.barTrack}>
                        <Bar value={entry.share} max={1} color={F.acc} />
                      </View>
                      <Text style={s.balValue}>{plural(entry.sets, "set")}</Text>
                    </Pressable>

                    {/* DRILL-DOWN BREAKDOWN BY INDIVIDUAL MUSCLE */}
                    {isExpanded && specificMuscles.length > 0 ? (
                      <View style={s.drillDownContainer}>
                        {specificMuscles.map(([mName, mSets]) => (
                          <View key={mName} style={s.drillDownRow}>
                            <Text style={s.drillDownName}>
                              {displayName(mName)}
                            </Text>
                            <Text style={s.drillDownValue}>
                              {plural(mSets, "set")}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* 3. PR FEED */}
          {prFeed.length > 0 ? (
            <View style={s.gap}>
              <View style={s.prHeaderRow}>
                <Trophy size={16} color={F.acc} />
                <Label>Personal records</Label>
              </View>
              {prFeed.map((item, idx) => {
                const d = dateFromKey(item.dateKey);
                return (
                  <Pressable
                    key={`${item.session.id}-${item.exerciseName}-${idx}`}
                    accessibilityRole="button"
                    accessibilityLabel={`PR: ${item.exerciseName} ${round1(item.weight)} ${item.unit} for ${item.reps} reps`}
                    onPress={() => {
                      tap();
                      onOpen(item.session);
                    }}
                    style={s.prItemRow}
                  >
                    <View style={s.prLeft}>
                      <Text style={s.prExerciseName} numberOfLines={1}>
                        {displayName(item.exerciseName)}
                      </Text>
                      <Text style={s.prDate}>
                        {`${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`}
                      </Text>
                    </View>
                    <Text style={s.prScore}>
                      {`${round1(item.weight)} ${item.unit} × ${item.reps}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* 4. WORKOUTS LIST GROUPED BY WEEK */}
          <View style={s.gap}>
            <Label>Workouts</Label>
            {groupedWeeks.map((week) => (
              <View key={week.title} style={s.weekGroup}>
                <View style={s.weekHeaderRow}>
                  <Text style={s.weekHeader}>{week.title}</Text>
                  <Text style={s.weekTotals}>
                    {`${plural(week.sessions.length, "workout")} · ${formatWeight(
                      Math.round(week.totalVol),
                      unit,
                    )}`}
                  </Text>
                </View>

                {week.sessions.map((session) => {
                  const date = dateFromKey(sessionDate(session));
                  const dur = session.backdated
                    ? "logged"
                    : formatDuration(durationMs(session, 0));
                  const totalSets = session.exercises.reduce(
                    (sum, e) => sum + e.sets.filter((st) => st.completed).length,
                    0,
                  );

                  return (
                    <View key={session.id} style={s.workoutRow}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`View workout ${session.name}`}
                        onPress={() => {
                          tap();
                          onOpen(session);
                        }}
                        style={s.rowLeft}
                      >
                        <View style={s.workoutTitleRow}>
                          <Text style={s.workoutName} numberOfLines={1}>
                            {displayName(session.name)}
                          </Text>
                          {session.prs && session.prs.length > 0 ? (
                            <View style={s.emberDot} />
                          ) : null}
                        </View>
                        <Text style={s.meta}>
                          {`${date.getDate()} ${MONTH_SHORT[date.getMonth()]} · ${plural(
                            session.exercises.length,
                            "exercise",
                          )} · ${plural(totalSets, "set")} · ${dur}`}
                        </Text>
                      </Pressable>

                      <View style={s.rowRight}>
                        <Text style={s.workoutVol}>
                          {getExerciseBestSet(session) ??
                            formatWeight(
                              fromKg(sessionVolumeKg(session), unit),
                              unit,
                            )}
                        </Text>
                        {onDelete ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Delete ${session.name}`}
                            hitSlop={8}
                            onPress={() => handleDeleteWorkout(session)}
                            style={s.rowOverflowBtn}
                          >
                            <MoreHorizontal size={18} color={F.mute} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}

            {recent.length > displayLimit && !findQuery.trim() ? (
              <Pressable
                onPress={() => setDisplayLimit((prev) => prev + 30)}
                style={s.loadMoreBtn}
                accessibilityRole="button"
                accessibilityLabel="Load older workouts"
              >
                <Text style={s.loadMoreText}>Load older workouts</Text>
              </Pressable>
            ) : null}
          </View>
        </>
      )}

      {/* CALENDAR SHEET */}
      {typeof CalendarSheet === "function" ? (
        <CalendarSheet
          visible={calendarOpen}
          onClose={() => setCalendarOpen(false)}
          summaryMap={summaryMap}
          todayKey={todayKey}
          selectedKey={todayKey}
          plan={plan}
          sessions={data.sessions}
          onSelectDate={(key) => {
            setCalendarOpen(false);
            const matched = data.sessions.find((s) => sessionDate(s) === key);
            if (matched) onOpen(matched);
          }}
          onStartPastWorkout={() => {
            setCalendarOpen(false);
          }}
        />
      ) : null}
      {/* DELETE CONFIRMATION SHEET */}
      <ConfirmSheet
        visible={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title="Delete workout?"
        body={
          pendingDelete
            ? `Remove "${displayName(pendingDelete.name)}" from your history? You can undo right after.`
            : ""
        }
        confirmLabel="Delete workout"
        onConfirm={confirmDeleteWorkout}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 14 },
  gap: { gap: 10 },
  meta: { color: F.mute, fontSize: 13 },
  headerControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  calBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: F.card,
    borderWidth: 1,
    borderColor: F.line,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryCard: { gap: 14, marginVertical: 8 },
  summaryEyebrow: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  summaryGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  summaryMetric: {
    flex: 1,
    alignItems: "center",
  },
  metricValue: {
    fontFamily: Q.font.displayMedium,
    fontSize: 26,
    fontWeight: "500",
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  metricLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 2,
  },
  metricDelta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 10,
    color: Q.accent.ember,
    marginTop: 2,
  },
  balanceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  rangeChips: {
    flexDirection: "row",
    gap: 6,
  },
  balanceGroupItem: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: F.line,
    paddingVertical: 4,
  },
  balRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 6,
  },
  balNameRow: {
    width: 86,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  balName: {
    color: F.ink,
    fontSize: 14,
    fontWeight: "500",
  },
  barTrack: {
    flex: 1,
    height: 8,
    backgroundColor: alpha(Q.color.ink, 0.08),
    borderRadius: 4,
    overflow: "hidden",
    justifyContent: "center",
  },
  balValue: {
    color: F.mute,
    width: 54,
    textAlign: "right",
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  drillDownContainer: {
    paddingLeft: 16,
    paddingBottom: 8,
    gap: 4,
  },
  drillDownRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
  },
  drillDownName: {
    color: F.dim,
    fontSize: 13,
  },
  drillDownValue: {
    color: F.mute,
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  prHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  prItemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: F.line,
  },
  prLeft: { flex: 1, gap: 2 },
  prExerciseName: { color: F.ink, fontSize: 14, fontWeight: "500" },
  prDate: { color: F.mute, fontSize: 12 },
  prScore: {
    fontFamily: Font.sans,
    color: F.acc,
    fontWeight: "600",
    fontSize: 14,
    fontVariant: ["tabular-nums"],
  },
  weekGroup: { marginTop: 6 },
  weekHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginTop: 10,
    marginBottom: 4,
  },
  weekHeader: {
    color: F.ink,
    fontFamily: FSerif,
    fontSize: 16,
    fontWeight: "300",
  },
  weekTotals: {
    color: F.mute,
    fontSize: 12,
  },
  workoutRow: {
    minHeight: 72,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  rowLeft: { flex: 1, gap: 4 },
  rowRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  workoutName: { color: Q.color.ink, fontSize: 16, fontFamily: Q.font.sansMedium, fontWeight: "500" },
  workoutVol: { color: Q.color.mute, fontSize: 14, textAlign: "right", fontVariant: ["tabular-nums"] },
  rowOverflowBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  gridContainer: {
    flexDirection: "row",
    marginVertical: 4,
  },
  gridStickyCol: {
    width: 128,
    borderRightWidth: 1,
    borderRightColor: Q.color.line,
  },
  gridStickyHead: {},
  gridStickyCell: {},
  gridExerciseName: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    fontWeight: "500",
    color: Q.color.ink,
  },
  gridRow: {
    flexDirection: "row",
  },
  gridCellHead: {
    height: 38,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  gridHeadText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    fontWeight: "400",
    color: Q.color.mute,
  },
  gridColWidth: {
    width: 90,
  },
  gridCellRow: {
    height: 48,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  gridCellContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  prDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Q.accent.ember,
    marginRight: 4,
  },
  gridCellText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  gridCellEmpty: {
    color: Q.color.mute,
  },
  gridCellTextPr: {
    fontWeight: "600",
    color: Q.color.ink,
  },
  sectionTitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  headerSentenceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  headerSentence: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
  },
  headerActionLinks: {
    flexDirection: "row",
    gap: 14,
    alignItems: "center",
  },
  actionLinkText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
  },
  actionLinkActive: {
    color: Q.accent.ember,
  },
  weekStripContainer: {
    marginVertical: 6,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 56,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 14,
    paddingHorizontal: 16,
    marginVertical: 8,
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: Q.font.sansRegular,
    color: Q.color.ink,
    paddingVertical: 0,
  },
  workoutTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  emberDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Q.accent.ember,
  },
  loadMoreBtn: {
    paddingVertical: 14,
    alignItems: "center",
  },
  loadMoreText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.accent.ember,
  },
});
