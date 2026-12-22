import { Plus } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Font } from "@/constants/design";
import { F } from "@/constants/forge-theme";
import { tap } from "@/components/workouts/forge-ui";
import { SetRow } from "@/components/workouts/set-row";
import { resolveLoadConvention, resolveMeasurementKind } from "@/services/data-contract";
import { parseRepTarget } from "@/services/forge/build";
import type { WorkoutExercise, WorkoutSet } from "@/types/gymos";
import { displayName, formatSetGroup } from "@/utils/format";

type PreviousHistory = {
  exercise: WorkoutExercise;
  sets: WorkoutSet[];
};

type ExerciseCardProps = {
  exercise: WorkoutExercise;
  exerciseIndex: number;
  unit: "kg" | "lb";
  previous?: PreviousHistory | null;
  isLinkedAbove?: boolean;
  isLinkedBelow?: boolean;
  highlightedSetIndices?: number[];
  onOptionsPress: () => void;
  onAddSet: () => void;
  onToggleWarmup: (setIndex: number) => void;
  onToggleFailure?: (setIndex: number) => void;
  onRemoveSet: (setIndex: number) => void;
  onSetMenu?: (setIndex: number) => void;
  onWeightCommit: (setIndex: number, setId: string, weight: number) => void;
  onRepsCommit: (setIndex: number, setId: string, reps: number) => void;
  onToggleDone: (setIndex: number) => void;
  progressionSuggestion?: {
    suggestedWeight: number;
    unit: string;
    text: string;
    explanation?: string;
  } | null;
  onApplyProgression?: (weight: number) => void;
};

export function ExerciseCard({
  exercise,
  exerciseIndex,
  unit,
  previous,
  isLinkedAbove = false,
  isLinkedBelow = false,
  highlightedSetIndices,
  onOptionsPress,
  onAddSet,
  onToggleWarmup,
  onToggleFailure,
  onRemoveSet,
  onSetMenu,
  onWeightCommit,
  onRepsCommit,
  onToggleDone,
  progressionSuggestion,
  onApplyProgression,
}: ExerciseCardProps) {
  // Format the "Last" line with shared set group notation:
  // e.g., "Last · 3 × 20 @ 35 kg" or "Last · 35 kg × 20, 30 kg × 12"
  const lastLine = previous
    ? `Last · ${formatSetGroup(previous.sets, unit, previous.exercise.bodyweight)}`
    : "First time";

  let workSetCounter = 0;

  const measurementKind = resolveMeasurementKind(exercise);
  const loadConvention = resolveLoadConvention({
    loadConvention: exercise.loadConvention,
    loadType: exercise.loadType,
    measurementKind,
  });
  const isAssisted =
    measurementKind === "assisted_reps" || exercise.loadType === "assisted";
  const isBodyweight =
    Boolean(exercise.bodyweight) ||
    measurementKind === "bodyweight_reps" ||
    exercise.loadType === "bodyweight" ||
    isAssisted;
  const isTimed = measurementKind === "timed" || exercise.loadType === "timed";
  const isDistance = measurementKind === "distance";
  const repTargetParsed = parseRepTarget(exercise.repTarget);
  const isPlanAmrap = repTargetParsed.kind === "amrap";

  const weightHeader = isAssisted
    ? "ASSIST"
    : isBodyweight
      ? `+${unit.toUpperCase()}`
      : loadConvention === "per_limb"
        ? `${unit.toUpperCase()} EACH`
        : loadConvention === "stack"
          ? `STACK ${unit.toUpperCase()}`
          : unit.toUpperCase();
  const repsHeader = isTimed ? "SEC" : isDistance ? "M" : "REPS";

  return (
    <View
      style={[
        styles.card,
        (isLinkedAbove || isLinkedBelow) && styles.linkedRail,
        isLinkedAbove && styles.linkedAbove,
      ]}
    >
      {/* Superset indicator */}
      {isLinkedBelow && !isLinkedAbove ? (
        <Text style={styles.supersetTag}>SUPERSET</Text>
      ) : null}

      {/* Top Header: Index badge + Exercise Name + Overflow ⋯ */}
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <View style={styles.indexBadge}>
            <Text style={styles.indexBadgeText}>{exerciseIndex + 1}</Text>
          </View>
          <Text style={styles.exerciseName} numberOfLines={2}>
            {displayName(exercise.name)}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Options for ${exercise.name}`}
          onPress={() => {
            tap();
            onOptionsPress();
          }}
          style={styles.overflowBtn}
          hitSlop={8}
        >
          <Text style={styles.overflowBtnText}>⋯</Text>
        </Pressable>
      </View>

      {/* "Last" summary line */}
      <Text style={styles.lastLine} numberOfLines={1}>
        {lastLine}
      </Text>

      {/* Target reps line if set */}
      {exercise.repTarget ? (
        <Text style={styles.targetLine} numberOfLines={1}>
          {`Target · ${exercise.repTarget} reps`}
        </Text>
      ) : null}

      {/* Progress or tip badges */}
      {exercise.progressed ? (
        <Text style={styles.progressText}>
          {`Planned load updated. Check the weight before your next set.`}
        </Text>
      ) : null}
      {exercise.tip ? (
        <Text style={styles.tipText}>{`Tip · ${exercise.tip}`}</Text>
      ) : null}

      {progressionSuggestion ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={progressionSuggestion.text}
          accessibilityHint={progressionSuggestion.explanation ?? "Tap to apply to unfinished sets"}
          onPress={() => onApplyProgression?.(progressionSuggestion.suggestedWeight)}
          hitSlop={6}
        >
          <Text style={styles.progressionSuggestionText}>
            {progressionSuggestion.text}
          </Text>
          {progressionSuggestion.explanation ? (
            <Text style={styles.progressionExplanationText}>
              {progressionSuggestion.explanation}
            </Text>
          ) : null}
        </Pressable>
      ) : null}

      <View style={styles.divider} />

      {/* Table Column Headers (rendered once) */}
      <View style={styles.tableHeader}>
        <Text style={[styles.th, styles.thSet]}>SET</Text>
        <Text style={[styles.th, styles.thInput]}>{weightHeader}</Text>
        <Text style={[styles.th, styles.thInput]}>{repsHeader}</Text>
        <Text style={[styles.th, styles.thPrev]}>Previous</Text>
        <Text style={[styles.th, styles.thCheck]}>✓</Text>
      </View>

      {/* Set Rows or Empty Hint */}
      {exercise.sets.length === 0 ? (
        <Text style={styles.emptyHint}>
          No sets yet. Tap + Add set to start
        </Text>
      ) : (
        exercise.sets.map((set, setIndex) => {
          if (!set.warmup) workSetCounter += 1;
          const refSet = previous
            ? previous.sets[setIndex] ?? previous.sets[previous.sets.length - 1]
            : undefined;

          return (
            <View key={set.id}>
              <SetRow
                set={set}
                setIndex={setIndex}
                workSetNumber={workSetCounter}
                unit={unit}
                bodyweight={isBodyweight}
                isTimed={isTimed}
                isFailure={isPlanAmrap}
                isHighlighted={highlightedSetIndices?.includes(setIndex)}
                refSet={refSet}
                onToggleWarmup={() => onToggleWarmup(setIndex)}
                onToggleFailure={
                  onToggleFailure ? () => onToggleFailure(setIndex) : undefined
                }
                onRemove={() => onRemoveSet(setIndex)}
                onMenu={onSetMenu ? () => onSetMenu(setIndex) : undefined}
                onWeightCommit={(weight) =>
                  onWeightCommit(setIndex, set.id, weight)
                }
                onRepsCommit={(reps) => onRepsCommit(setIndex, set.id, reps)}
                onToggleDone={() => onToggleDone(setIndex)}
              />
              {setIndex === 0 && isBodyweight ? (
                <Text style={styles.bodyweightHelper}>
                  Extra load. Use − for assistance.
                </Text>
              ) : null}
            </View>
          );
        })
      )}

      {/* Note text if present */}
      {exercise.note ? (
        <Text style={styles.noteText}>{exercise.note}</Text>
      ) : null}

      {/* Bottom "+ Add set" full-width quiet button */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add set"
        onPress={() => {
          tap();
          onAddSet();
        }}
        style={styles.addSetButton}
      >
        <Plus size={16} color={F.acc} />
        <Text style={styles.addSetText}>Add set</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: F.card,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: F.line,
    paddingVertical: 16,
    paddingHorizontal: 0,
    marginTop: 16,
  },
  linkedRail: {
    borderLeftWidth: 3,
    borderLeftColor: F.acc,
    paddingLeft: 14,
  },
  linkedAbove: {
    marginTop: 8,
  },
  supersetTag: {
    color: F.acc,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: "700",
    marginBottom: 6,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  titleGroup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  indexBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: F.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: F.line,
    alignItems: "center",
    justifyContent: "center",
  },
  indexBadgeText: {
    fontFamily: Font.sans,
    fontSize: 12,
    fontWeight: "700",
    color: F.mute,
  },
  exerciseName: {
    fontFamily: Font.serif,
    fontSize: 20,
    fontWeight: "600",
    color: F.ink,
    flexShrink: 1,
  },
  overflowBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -8,
    marginRight: -8,
  },
  overflowBtnText: {
    fontFamily: Font.sans,
    fontSize: 22,
    fontWeight: "700",
    color: F.mute,
    lineHeight: 24,
  },
  lastLine: {
    fontFamily: Font.sans,
    fontSize: 13,
    color: F.mute,
    marginTop: 4,
    marginLeft: 34,
  },
  targetLine: {
    fontFamily: Font.sans,
    fontSize: 13,
    color: F.dim,
    marginTop: 2,
    marginLeft: 34,
  },
  progressText: {
    fontFamily: Font.sans,
    color: F.ok,
    fontSize: 13,
    marginTop: 6,
    marginLeft: 34,
  },
  bodyweightHint: {
    fontFamily: Font.sans,
    color: F.mute,
    fontSize: 12,
    marginTop: 4,
    marginLeft: 34,
  },
  tipText: {
    fontFamily: Font.sans,
    color: F.mute,
    fontSize: 12,
    fontStyle: "italic",
    marginTop: 4,
    marginLeft: 34,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: F.line,
    marginTop: 12,
    marginBottom: 8,
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  th: {
    fontFamily: Font.sans,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: "600",
    color: F.mute,
    textAlign: "center",
  },
  thSet: {
    width: 44,
    textAlign: "center",
  },
  thInput: {
    flex: 1,
    maxWidth: 80,
  },
  thPrev: {
    width: 58,
    letterSpacing: 0,
  },
  thCheck: {
    width: 44,
  },
  emptyHint: {
    fontFamily: Font.sans,
    color: F.dim,
    fontSize: 13,
    textAlign: "center",
    paddingVertical: 14,
  },
  noteText: {
    fontFamily: Font.sans,
    color: F.mute,
    fontSize: 13,
    marginTop: 10,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: F.line,
  },
  addSetButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 4,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: F.line,
    borderStyle: "dashed",
    marginTop: 12,
  },
  addSetText: {
    fontFamily: Font.sans,
    fontSize: 14,
    fontWeight: "600",
    color: F.acc,
  },
  bodyweightHelper: {
    fontFamily: Font.sans,
    fontSize: 12,
    color: F.mute,
    marginTop: 4,
    marginBottom: 6,
    paddingLeft: 4,
  },
  progressionSuggestionText: {
    fontFamily: Font.sans,
    fontSize: 12,
    color: F.mute,
    marginTop: 4,
  },
  progressionExplanationText: {
    fontFamily: Font.sans,
    fontSize: 11,
    color: F.dim,
    marginTop: 2,
  },
});
