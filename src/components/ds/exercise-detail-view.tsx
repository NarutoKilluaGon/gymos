import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { Q } from "@/constants/quiet";
import { HeroStat } from "@/components/ds/hero-stat";
import { ExerciseProgressChart } from "@/components/progress/exercise-progress-chart";
import {
  getExerciseHistory,
  type ExercisePerformance,
} from "@/storage/repositories/workout-progress";
import type { CatalogExercise } from "@/types/forge";
import type { Exercise } from "@/data/exercises";

export type ExerciseDetailViewProps = {
  exercise: CatalogExercise | Exercise;
  onBack: () => void;
  onEdit?: (exercise: CatalogExercise | Exercise) => void;
  onArchive?: (exercise: CatalogExercise | Exercise) => void;
  onRestore?: (exercise: CatalogExercise | Exercise) => void;
  onDelete?: (exercise: CatalogExercise | Exercise) => void;
  children?: React.ReactNode;
};

export function ExerciseDetailView({
  exercise,
  onBack,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
  children,
}: ExerciseDetailViewProps) {
  const [history, setHistory] = useState<ExercisePerformance[]>([]);

  useEffect(() => {
    let cancelled = false;
    getExerciseHistory(exercise.id)
      .then((data) => {
        if (!cancelled) setHistory(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [exercise.id]);

  const { topWeight, topWeightUnit, est1RM, last3Sessions } = useMemo(() => {
    const completed = history.filter(
      (h) => h.completed && typeof h.weight === "number" && h.weight > 0,
    );

    if (completed.length === 0) {
      return {
        topWeight: null,
        topWeightUnit: "kg",
        est1RM: null,
        last3Sessions: [],
      };
    }

    let maxWeight = 0;
    let unit = completed[0].unit ?? "kg";
    let max1RM = 0;

    for (const set of completed) {
      const w = set.weight ?? 0;
      if (w > maxWeight) {
        maxWeight = w;
        unit = set.unit ?? "kg";
      }
      const epley = w * (1 + (set.reps || 1) / 30);
      if (epley > max1RM) {
        max1RM = epley;
      }
    }

    // Group by workoutId / timestamp to find last 3 distinct sessions
    const sessionMap = new Map<string, ExercisePerformance[]>();
    for (const set of history) {
      const key = set.workoutId || set.timestamp.split("T")[0];
      const list = sessionMap.get(key) ?? [];
      list.push(set);
      sessionMap.set(key, list);
    }

    const sessions = Array.from(sessionMap.entries())
      .map(([id, sets]) => {
        const sortedSets = [...sets].sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
        );
        const timestamp = sortedSets[0]?.timestamp || "";
        const bestSet = [...sets]
          .filter((s) => s.completed && typeof s.weight === "number")
          .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))[0];
        return {
          id,
          timestamp,
          summary: bestSet
            ? `${bestSet.weight} ${bestSet.unit ?? "kg"} × ${bestSet.reps} reps`
            : `${sets.length} sets`,
        };
      })
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 3);

    return {
      topWeight: maxWeight > 0 ? maxWeight : null,
      topWeightUnit: unit,
      est1RM: max1RM > 0 ? Math.round(max1RM * 10) / 10 : null,
      last3Sessions: sessions,
    };
  }, [history]);

  const instructions =
    ("instructions" in exercise && exercise.instructions) ||
    ("how" in exercise && exercise.how) ||
    null;

  const equipment =
    ("equipment" in exercise && exercise.equipment) ||
    ("loadType" in exercise && exercise.loadType) ||
    "Standard";

  const handleDelete = () => {
    Alert.alert(
      "Delete exercise",
      `Are you sure you want to permanently delete "${exercise.name}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => onDelete?.(exercise),
        },
      ],
    );
  };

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
        <Text style={styles.headerTitle} numberOfLines={1}>
          {exercise.name}
        </Text>
        <Text style={styles.moduleName}>Exercises</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero: Top Weight or Est 1RM */}
        <View style={styles.heroSection}>
          <HeroStat
            value={topWeight ? `${topWeight} ${topWeightUnit}` : "--"}
            unit="top weight"
            sentence={est1RM ? `Est. 1RM: ${est1RM} ${topWeightUnit}` : "No completed sets recorded"}
          />
        </View>

        {/* Specs */}
        <View style={styles.specsSection}>
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>Muscle group</Text>
            <Text style={styles.specValue}>{exercise.muscleGroup}</Text>
          </View>
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>Equipment</Text>
            <Text style={styles.specValue}>
              {typeof equipment === "string"
                ? equipment.charAt(0).toUpperCase() + equipment.slice(1)
                : String(equipment)}
            </Text>
          </View>
        </View>

        {/* Progress Chart (PRs) */}
        <View style={styles.chartSection}>
          <Text style={styles.sectionTitle}>PRs & Progress</Text>
          <ExerciseProgressChart history={history} />
        </View>

        {/* Last 3 Sessions */}
        {last3Sessions.length > 0 ? (
          <View style={styles.sessionsSection}>
            <Text style={styles.sectionTitle}>Recent sessions</Text>
            {last3Sessions.map((session) => {
              const d = new Date(session.timestamp);
              const formattedDate = isNaN(d.getTime())
                ? session.timestamp
                : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
              return (
                <View key={session.id} style={styles.sessionRow}>
                  <Text style={styles.sessionDate}>{formattedDate}</Text>
                  <Text style={styles.sessionSummary}>{session.summary}</Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Notes / Tips / Technique */}
        {instructions ? (
          <View style={styles.instructionsSection}>
            <Text style={styles.sectionTitle}>Technique & notes</Text>
            <Text style={styles.instructionsText}>{instructions}</Text>
          </View>
        ) : null}

        {/* Action Links */}
        <View style={styles.linksSection}>
          {onEdit ? (
            <Pressable
              onPress={() => onEdit(exercise)}
              style={styles.linkButton}
              accessibilityRole="button"
              accessibilityLabel="Edit exercise"
            >
              <Text style={styles.linkText}>Edit</Text>
            </Pressable>
          ) : null}

          {onArchive ? (
            <Pressable
              onPress={() => onArchive(exercise)}
              style={styles.linkButton}
              accessibilityRole="button"
              accessibilityLabel="Archive exercise"
            >
              <Text style={styles.linkText}>Archive</Text>
            </Pressable>
          ) : null}

          {onRestore ? (
            <Pressable
              onPress={() => onRestore(exercise)}
              style={styles.linkButton}
              accessibilityRole="button"
              accessibilityLabel="Restore exercise"
            >
              <Text style={styles.linkText}>Restore</Text>
            </Pressable>
          ) : null}

          {onDelete ? (
            <Pressable
              onPress={handleDelete}
              style={styles.linkButton}
              accessibilityRole="button"
              accessibilityLabel="Delete exercise permanently"
            >
              <Text style={[styles.linkText, styles.deleteText]}>Delete permanently</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
      {children}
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
    marginRight: 12,
  },
  headerTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    color: Q.color.ink,
  },
  moduleName: {
    fontSize: 13,
    color: Q.accent.ember,
    fontWeight: "600",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 32,
  },
  heroSection: {
    marginBottom: 24,
  },
  specsSection: {
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    marginBottom: 24,
  },
  specRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  specLabel: {
    fontSize: 16,
    fontWeight: "500",
    color: Q.color.ink,
  },
  specValue: {
    fontSize: 16,
    color: Q.color.ink,
  },
  chartSection: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 13,
    color: Q.color.mute,
    marginBottom: 12,
  },
  sessionsSection: {
    marginBottom: 24,
  },
  sessionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  sessionDate: {
    fontSize: 14,
    color: Q.color.ink,
  },
  sessionSummary: {
    fontSize: 14,
    color: Q.color.mute,
    fontVariant: ["tabular-nums"],
  },
  instructionsSection: {
    marginBottom: 24,
  },
  instructionsText: {
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
  },
  linksSection: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
    paddingTop: 8,
  },
  linkButton: {
    paddingVertical: 8,
  },
  linkText: {
    fontSize: 14,
    color: Q.color.ink,
    textDecorationLine: "underline",
  },
  deleteText: {
    color: Q.color.mute,
  },
});
