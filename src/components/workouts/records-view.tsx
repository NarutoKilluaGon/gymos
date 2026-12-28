import { exerciseDisplayName } from "@/services/exercise-display-name";
import { buildCatalog } from "@/services/forge/catalog";
import { isFlaggedSet } from "@/services/forge/hygiene";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ChevronLeft, Search, X } from "lucide-react-native";
import { Q } from "@/constants/quiet";
import { MUSCLE_GROUPS, type Exercise } from "@/data/exercises";
import type { WorkoutSession } from "@/types/gymos";
import { round1, type WeightUnit } from "@/services/forge/load";
import { ExerciseDetailView } from "@/components/ds/exercise-detail-view";
import { getTodayKey } from "@/utils/date";
import type { CatalogExercise } from "@/types/forge";

export type RecordExercise = CatalogExercise | Exercise;

export type RecordsViewProps = {
  sessions: readonly WorkoutSession[];
  catalog?: readonly (CatalogExercise | Exercise)[];
  unit: WeightUnit;
  onBack: () => void;
  onSelectExercise?: (exercise: RecordExercise) => void;
};

type ExerciseRecords = {
  exercise: RecordExercise;
  heaviest?: { value: number; reps: number; date: string; delta?: number };
  best1RM?: { value: number; fromWeight: number; fromReps: number; date: string; delta?: number };
  mostReps?: { reps: number; weight: number; date: string; delta?: number };
  bestVolume?: { volume: number; date: string; delta?: number };
  isNewThisMonth?: boolean;
};

export function RecordsView({
  sessions,
  catalog = buildCatalog(),
  unit,
  onBack,
  onSelectExercise,
}: RecordsViewProps) {
  const [selectedMuscle, setSelectedMuscle] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [detailExercise, setDetailExercise] = useState<RecordExercise | null>(null);

  const currentMonthKey = useMemo(() => {
    return getTodayKey().substring(0, 7); // "YYYY-MM"
  }, []);

  // Compute records per exercise from completed sessions
  const exerciseRecordsMap = useMemo(() => {
    const completed = sessions.filter((s) => s.endedAt && !s.ignoreInAnalytics);
    // Sort oldest to newest to compute deltas over previous records
    const chronological = [...completed].sort(
      (a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime(),
    );

    const map = new Map<string, ExerciseRecords>();

    for (const session of chronological) {
      const sDate = (session.date ?? session.startedAt).substring(0, 10);
      const isThisMonth = sDate.startsWith(currentMonthKey);

      for (const ex of session.exercises) {
        const foundEx: RecordExercise =
          catalog.find((c) => c.id === ex.exerciseId) ??
          catalog.find((c) => c.name.toLowerCase() === ex.name.toLowerCase()) ?? {
            id: ex.exerciseId,
            name: exerciseDisplayName(ex.exerciseId, ex.name),
            muscleGroup: "Chest",
            bodyweight: false,
          };

        let rec = map.get(foundEx.id);
        if (!rec) {
          rec = { exercise: foundEx };
          map.set(foundEx.id, rec);
        }
        const currentRec: ExerciseRecords = rec;

        const validSets = ex.sets.filter(
          (st) =>
            st.completed &&
            !st.warmup &&
            typeof st.weight === "number" &&
            st.weight > 0 &&
            !isFlaggedSet(st, unit),
        );

        // 1. Heaviest weight & 2. Best 1RM & 3. Most reps
        for (const st of validSets) {
          const w = st.weight!;
          const r = st.reps;
          const e1rm = Math.round(w * (1 + r / 30));

          // Heaviest
          if (!currentRec.heaviest || w > currentRec.heaviest.value) {
            const prev = currentRec.heaviest?.value;
            currentRec.heaviest = {
              value: w,
              reps: r,
              date: sDate,
              delta: prev ? round1(w - prev) : undefined,
            };
            if (isThisMonth) currentRec.isNewThisMonth = true;
          }

          // Best 1RM
          if (!currentRec.best1RM || e1rm > currentRec.best1RM.value) {
            const prev = currentRec.best1RM?.value;
            currentRec.best1RM = {
              value: e1rm,
              fromWeight: w,
              fromReps: r,
              date: sDate,
              delta: prev ? round1(e1rm - prev) : undefined,
            };
            if (isThisMonth) currentRec.isNewThisMonth = true;
          }

          // Most reps at a significant weight (>= 50% max)
          if (!currentRec.mostReps || r > currentRec.mostReps.reps) {
            const prev = currentRec.mostReps?.reps;
            currentRec.mostReps = {
              reps: r,
              weight: w,
              date: sDate,
              delta: prev ? r - prev : undefined,
            };
            if (isThisMonth) currentRec.isNewThisMonth = true;
          }
        }

        // 4. Best session volume for this exercise
        const sessionVol = validSets.reduce((sum, st) => sum + st.weight! * st.reps, 0);
        if (sessionVol > 0 && (!currentRec.bestVolume || sessionVol > currentRec.bestVolume.volume)) {
          const prev = currentRec.bestVolume?.volume;
          currentRec.bestVolume = {
            volume: sessionVol,
            date: sDate,
            delta: prev ? round1(sessionVol - prev) : undefined,
          };
          if (isThisMonth) currentRec.isNewThisMonth = true;
        }
      }
    }

    return map;
  }, [sessions, catalog, currentMonthKey, unit]);

  const allRecords = useMemo(() => {
    return Array.from(exerciseRecordsMap.values()).filter(
      (r) => r.heaviest || r.best1RM || r.mostReps || r.bestVolume,
    );
  }, [exerciseRecordsMap]);

  // "New this month" records
  const showNewThisMonth = !searchQuery.trim() && selectedMuscle === "All";
  const newThisMonth = useMemo(() => {
    return allRecords.filter((r) => r.isNewThisMonth);
  }, [allRecords]);

  // Filtered by muscle group and search query (dedupes against New this month when shown)
  const filteredRecords = useMemo(() => {
    let list = allRecords;

    if (showNewThisMonth && newThisMonth.length > 0) {
      const newIds = new Set(newThisMonth.map((r) => r.exercise.id));
      list = list.filter((r) => !newIds.has(r.exercise.id));
    }

    if (selectedMuscle !== "All") {
      list = list.filter((r) => r.exercise.muscleGroup === selectedMuscle);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((r) => r.exercise.name.toLowerCase().includes(q));
    }

    // Alphabetical
    return [...list].sort((a, b) => a.exercise.name.localeCompare(b.exercise.name));
  }, [allRecords, selectedMuscle, searchQuery, showNewThisMonth, newThisMonth]);

  const muscleTabs = useMemo(() => ["All", ...MUSCLE_GROUPS], []);

  const handleOpenExercise = (ex: RecordExercise) => {
    if (onSelectExercise) {
      onSelectExercise(ex);
    } else {
      setDetailExercise(ex);
    }
  };

  if (detailExercise) {
    return (
      <ExerciseDetailView
        exercise={detailExercise}
        onBack={() => setDetailExercise(null)}
      />
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={22} color={Q.color.ink} strokeWidth={2} />
        </Pressable>
        <Text style={styles.headerTitle}>Records</Text>
        <Text style={styles.moduleName}>Forge</Text>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBox}>
        <Search size={16} color={Q.color.mute} style={styles.searchIcon} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Find exercise records..."
          placeholderTextColor={Q.color.mute}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Find exercise records"
        />
        {searchQuery.length > 0 ? (
          <Pressable
            onPress={() => setSearchQuery("")}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <X size={16} color={Q.color.mute} />
          </Pressable>
        ) : null}
      </View>

      {/* Horizontally scrollable muscle group text tabs */}
      <View style={styles.tabsWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContent}
        >
          {muscleTabs.map((tab) => {
            const active = selectedMuscle === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setSelectedMuscle(tab)}
                style={[styles.tabItem, active && styles.tabItemActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab}
              >
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                  {tab}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* NEW THIS MONTH SECTION */}
        {!searchQuery.trim() && selectedMuscle === "All" && newThisMonth.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.emberDot} />
              <Text style={styles.sectionTitle}>New this month</Text>
            </View>

            {newThisMonth.map((rec) => (
              <ExerciseRecordCard
                key={`new-${rec.exercise.id}`}
                rec={rec}
                unit={unit}
                onPress={() => handleOpenExercise(rec.exercise)}
              />
            ))}
          </View>
        ) : null}

        {/* ALL BY EXERCISE */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>All exercises</Text>

          {filteredRecords.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No records found</Text>
              <Text style={styles.emptySubtitle}>
                Completed workout sets with weights will automatically appear here.
              </Text>
            </View>
          ) : (
            filteredRecords.map((rec) => (
              <ExerciseRecordCard
                key={rec.exercise.id}
                rec={rec}
                unit={unit}
                onPress={() => handleOpenExercise(rec.exercise)}
              />
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function ExerciseRecordCard({
  rec,
  unit,
  onPress,
}: {
  rec: ExerciseRecords;
  unit: WeightUnit;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`View details for ${rec.exercise.name}`}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.exerciseName} numberOfLines={1}>
          {rec.exercise.name}
        </Text>
        <Text style={styles.muscleBadge}>{rec.exercise.muscleGroup}</Text>
      </View>

      <View style={styles.recordsGrid}>
        {/* Heaviest Weight */}
        {rec.heaviest ? (
          <RecordRow
            label="Heaviest weight"
            value={`${round1(rec.heaviest.value)} ${unit}`}
            subText={
              rec.heaviest.delta
                ? `${rec.heaviest.date} · +${rec.heaviest.delta} ${unit} over previous`
                : rec.heaviest.date
            }
          />
        ) : null}

        {/* Best 1RM */}
        {rec.best1RM ? (
          <RecordRow
            label="Estimated 1RM"
            value={`${round1(rec.best1RM.value)} ${unit}`}
            subText={
              rec.best1RM.delta
                ? `${rec.best1RM.date} · +${rec.best1RM.delta} ${unit} over previous`
                : rec.best1RM.date
            }
          />
        ) : null}

        {/* Most Reps */}
        {rec.mostReps ? (
          <RecordRow
            label="Most reps"
            value={`${rec.mostReps.reps} reps`}
            subText={`${rec.mostReps.date} · at ${round1(rec.mostReps.weight)} ${unit}`}
          />
        ) : null}

        {/* Best Session Volume */}
        {rec.bestVolume ? (
          <RecordRow
            label="Best session volume"
            value={`${round1(rec.bestVolume.volume)} ${unit}`}
            subText={
              rec.bestVolume.delta
                ? `${rec.bestVolume.date} · +${rec.bestVolume.delta} ${unit} over previous`
                : rec.bestVolume.date
            }
          />
        ) : null}
      </View>
    </Pressable>
  );
}

function RecordRow({
  label,
  value,
  subText,
}: {
  label: string;
  value: string;
  subText: string;
}) {
  return (
    <View style={styles.recordRow}>
      <View style={styles.recordRowTop}>
        <Text style={styles.recordLabel}>{label}</Text>
        <Text style={styles.recordValue}>{value}</Text>
      </View>
      <Text style={styles.recordSub}>{subText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  backButton: {
    padding: 4,
    marginRight: 12,
  },
  headerTitle: {
    flex: 1,
    fontFamily: Q.font.displaySemiBold,
    fontSize: 20,
    color: Q.color.ink,
  },
  moduleName: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.accent.ember,
    fontWeight: "600",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 56,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 14,
    paddingHorizontal: 16,
    marginHorizontal: 24,
    marginTop: 16,
    marginBottom: 12,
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
  tabsWrapper: {
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  tabsContent: {
    paddingHorizontal: 24,
    gap: 20,
    paddingBottom: 8,
  },
  tabItem: {
    paddingVertical: 6,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabItemActive: {
    borderBottomColor: Q.accent.ember,
  },
  tabLabel: {
    fontSize: 14,
    fontFamily: Q.font.sansMedium,
    color: Q.color.mute,
  },
  tabLabelActive: {
    color: Q.accent.ember,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 48,
  },
  section: {
    marginBottom: 32,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },
  emberDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Q.accent.ember,
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    marginBottom: 14,
  },
  card: {
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    paddingVertical: 18,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  exerciseName: {
    flex: 1,
    fontSize: 16,
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
  },
  muscleBadge: {
    fontSize: 12,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    marginLeft: 8,
  },
  recordsGrid: {
    gap: 12,
  },
  recordRow: {
    gap: 2,
  },
  recordRowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  recordLabel: {
    fontSize: 13,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
  },
  recordValue: {
    fontSize: 16,
    fontFamily: Q.font.displaySemiBold,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  recordSub: {
    fontSize: 13,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
  },
  emptyContainer: {
    paddingVertical: 40,
    alignItems: "center",
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    textAlign: "center",
    marginTop: 6,
    maxWidth: 280,
  },
});

export type RecentRecordSummary = {
  exerciseId: string;
  exerciseName: string;
  weight: number;
  reps: number;
  unit: string;
  date: string;
};

export function getRecentRecords(
  sessions: readonly WorkoutSession[],
  limit = 3,
): RecentRecordSummary[] {
  const records: RecentRecordSummary[] = [];
  const completed = [...sessions]
    .filter((s) => Boolean(s.endedAt))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  for (const s of completed) {
    for (const ex of s.exercises) {
      for (const st of ex.sets) {
        if (st.completed && !st.warmup && st.weight && st.weight > 0) {
          records.push({
            exerciseId: ex.exerciseId,
            exerciseName: exerciseDisplayName(ex.exerciseId, ex.name),
            weight: st.weight,
            reps: st.reps,
            unit: st.unit || "lb",
            date: s.date || "",
          });
          if (records.length >= limit) return records;
        }
      }
    }
  }
  return records;
}
