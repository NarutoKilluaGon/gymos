import { Check } from "lucide-react-native";
import { useRef } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { hapticLight, hapticMedium } from "@/utils/haptics";

import { Font } from "@/constants/design";
import { F } from "@/constants/forge-theme";
import { Q } from "@/constants/quiet";
import { NumberField } from "@/components/workouts/number-field";
import { checkSetSanity } from "@/services/forge/hygiene";
import { round1 } from "@/services/forge/load";
import type { WorkoutSet } from "@/types/gymos";

type SetRowProps = {
  set: WorkoutSet;
  setIndex: number;
  workSetNumber: number;
  unit: "kg" | "lb";
  bodyweight?: boolean;
  isTimed?: boolean;
  isFailure?: boolean;
  isHighlighted?: boolean;
  refSet?: { weight?: number; reps?: number };
  onToggleWarmup: () => void;
  onToggleFailure?: () => void;
  onRemove: () => void;
  onMenu?: () => void;
  onWeightCommit: (weight: number) => void;
  onRepsCommit: (reps: number) => void;
  onToggleDone: () => void;
};

export function SetRow({
  set,
  setIndex,
  workSetNumber,
  unit,
  bodyweight = false,
  isTimed = false,
  isFailure = false,
  isHighlighted = false,
  refSet,
  onToggleWarmup,
  onToggleFailure,
  onRemove,
  onMenu,
  onWeightCommit,
  onRepsCommit,
  onToggleDone,
}: SetRowProps) {
  const checkScale = useRef(new Animated.Value(1)).current;
  const effectiveFailure = Boolean(set.toFailure) || Boolean(isFailure);
  const weightPlaceholder = refSet?.weight
    ? String(round1(refSet.weight))
    : bodyweight
      ? "+0"
      : "—";

  const repsPlaceholder = effectiveFailure
    ? "max"
    : refSet?.reps
      ? String(refSet.reps)
      : isTimed
        ? "30"
        : "—";

  const prevText =
    effectiveFailure && refSet?.reps !== undefined
      ? String(refSet.reps)
      : refSet?.weight !== undefined && refSet?.reps !== undefined
        ? `${round1(refSet.weight)}×${refSet.reps}`
        : refSet?.reps !== undefined
          ? String(refSet.reps)
          : "—";

  const sanity = checkSetSanity({
    reps: set.reps,
    weight: set.weight,
    unit: set.unit ?? unit,
    confirmedUnusual: set.confirmedUnusual,
  });

  return (
    <View>
    <View style={[styles.row, isHighlighted && styles.rowHighlighted]}>
      {/* 1. SET / WARMUP BADGE (tap = warmup, double tap / long tap = failure) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          set.warmup
            ? "Warm-up set. Tap to make a work set"
            : effectiveFailure
              ? "Taken to failure"
              : "Tap to mark as warm-up"
        }
        accessibilityHint="Long press to remove"
        onPress={() => {
          void hapticLight();
          onToggleWarmup();
        }}
        onLongPress={onRemove}
        style={[
          styles.badge,
          set.warmup && styles.badgeWarm,
          !set.warmup && effectiveFailure && styles.badgeFailure,
        ]}
      >
        <Text
          style={[
            styles.badgeText,
            set.warmup && styles.badgeWarmText,
            !set.warmup && effectiveFailure && styles.badgeFailureText,
          ]}
        >
          {set.warmup
            ? "W"
            : effectiveFailure
              ? "F"
              : set.rir !== undefined
                ? `R${set.rir}`
                : String(workSetNumber)}
        </Text>
      </Pressable>

      {/* 2. WEIGHT INPUT */}
      <View style={styles.inputWrap}>
        <NumberField
          label={`Set ${setIndex + 1} weight`}
          decimal
          max={unit === "lb" ? 1100 : 500}
          value={set.weight}
          placeholder={weightPlaceholder}
          onCommit={onWeightCommit}
        />
      </View>

      {/* 3. REPS INPUT */}
      <View style={styles.inputWrap}>
        <NumberField
          label={`Set ${setIndex + 1} ${isTimed ? "seconds" : "reps"}`}
          max={isTimed ? 3600 : 200}
          value={set.reps}
          placeholder={repsPlaceholder}
          onCommit={onRepsCommit}
        />
      </View>

      {/* 4. PREV COLUMN (tappable to copy into row) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={prevText !== "—" ? `Copy previous ${prevText}` : "Previous set"}
        disabled={prevText === "—" || (refSet?.weight === undefined && refSet?.reps === undefined)}
        onPress={() => {
          if (refSet?.weight !== undefined) {
            onWeightCommit(refSet.weight);
          }
          if (refSet?.reps !== undefined) {
            onRepsCommit(refSet.reps);
          }
          void hapticLight();
        }}
        onLongPress={onMenu}
        style={styles.prevWrap}
      >
        <Text style={[styles.prevText, prevText !== "—" && styles.prevTextActive]}>
          {prevText}
        </Text>
      </Pressable>

      {/* 5. DONE CHECKBOX */}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: set.completed }}
        accessibilityLabel={`Set ${setIndex + 1} done`}
        onPress={() => {
          void hapticLight();
          Animated.sequence([
            Animated.timing(checkScale, {
              toValue: 1.18,
              duration: 100,
              useNativeDriver: true,
            }),
            Animated.spring(checkScale, {
              toValue: 1,
              speed: 40,
              bounciness: 6,
              useNativeDriver: true,
            }),
          ]).start();
          onToggleDone();
        }}
        onLongPress={() => {
          if (onMenu) {
            onMenu();
          } else if (onToggleFailure) {
            void hapticMedium();
            onToggleFailure();
          }
        }}
      >
        <Animated.View
          style={[
            styles.check,
            set.completed && styles.checkOn,
            isHighlighted && !set.completed && styles.checkHighlighted,
            { transform: [{ scale: checkScale }] },
          ]}
        >
          <Check
            size={20}
            strokeWidth={2.5}
            color={set.completed ? F.accInk : F.dim}
          />
        </Animated.View>
      </Pressable>
    </View>
    {sanity.flagged ? (
      <Text style={styles.sanityWarning} accessibilityLiveRegion="polite">
        {sanity.warning}
      </Text>
    ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 6,
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: F.card2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: F.line,
  },
  badgeWarm: {
    borderColor: F.warm,
    backgroundColor: Q.color.warmGoldBg,
  },
  badgeFailure: {
    borderColor: F.bad,
    backgroundColor: Q.color.failureRedBg,
  },
  badgeText: {
    fontFamily: Font.sans,
    fontSize: 13,
    fontWeight: "700",
    color: F.mute,
    fontVariant: ["tabular-nums"],
  },
  badgeWarmText: {
    color: F.warm,
  },
  badgeFailureText: {
    color: F.bad,
  },
  inputWrap: {
    flex: 1,
    maxWidth: 80,
  },
  prevWrap: {
    width: 58,
    alignItems: "center",
    justifyContent: "center",
  },
  prevText: {
    fontFamily: Font.sans,
    fontSize: 13,
    color: F.dim,
    fontVariant: ["tabular-nums"],
  },
  check: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: F.card2,
    borderWidth: 1,
    borderColor: F.line,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: {
    backgroundColor: F.acc,
    borderColor: F.acc,
  },
  rowHighlighted: {
    backgroundColor: Q.color.highlightGoldBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.color.highlightGold,
    paddingHorizontal: 4,
  },
  checkHighlighted: {
    borderColor: F.acc,
    borderWidth: 1.5,
  },
  prevTextActive: {
    color: F.mute,
  },
  sanityWarning: {
    fontFamily: Font.sans,
    fontSize: 11,
    color: Q.accent.ember,
    paddingLeft: 40,
    paddingTop: 2,
  },
});
