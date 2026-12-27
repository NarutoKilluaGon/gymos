import { router } from "expo-router";
import { CheckCircle2, Dumbbell, Play } from "lucide-react-native";
import { useEffect, useRef } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Card } from "@/components/ds/card";
import { HOME } from "@/constants/design";
import { Q, alpha } from "@/constants/quiet";
import { Spacing, Typography } from "@/constants/theme";
import type { PlanDay } from "@/types/forge";
import type { WorkoutSession } from "@/types/gymos";
import { formatDuration, formatNumber, plural } from "@/utils/format";

type WorkoutCardProps = {
  /** Today's workout, or null if none started yet. */
  workout?: WorkoutSession | null;
  /** Today's day from Forge's active plan, shown when no workout is active. */
  plannedDay?: PlanDay | null;
  /** Finished workout session from today, if any. */
  finishedToday?: WorkoutSession | null;
  /** True when today is scheduled as a rest day. */
  isRestDay?: boolean;
};

function exerciseCount(day: PlanDay): string {
  return plural(day.exercises.length, "exercise");
}

function describeWorkout(workout: WorkoutSession): {
  title: string;
  message: string;
} {
  const totalSets = workout.exercises.reduce(
    (count, exercise) => count + exercise.sets.length,
    0,
  );

  const cardioCount = workout.cardio?.length ?? 0;

  if (workout.exercises.length === 0 && cardioCount === 0) {
    return {
      title: workout.name,
      message: "Workout started — add your first exercise.",
    };
  }

  const parts: string[] = [];

  if (workout.exercises.length > 0) {
    parts.push(
      `${plural(workout.exercises.length, "exercise")}, ${plural(totalSets, "set")} logged`,
    );
  }

  if (cardioCount > 0) {
    parts.push(`${cardioCount} cardio`);
  }

  return {
    title: workout.name,
    message: parts.join(" · "),
  };
}

function describeFinishedWorkout(workout: WorkoutSession): string {
  const totalVolumeKg = workout.exercises.reduce((acc, ex) => {
    return acc + ex.sets.reduce((sAcc, s) => sAcc + (s.weight || 0) * (s.reps || 0), 0);
  }, 0);

  const durationMs =
    workout.endedAt && workout.startedAt
      ? new Date(workout.endedAt).getTime() - new Date(workout.startedAt).getTime()
      : 0;

  const parts: string[] = [];

  if (totalVolumeKg > 0) {
    parts.push(`${formatNumber(Math.round(totalVolumeKg))} kg`);
  }

  if (workout.exercises.length > 0) {
    parts.push(plural(workout.exercises.length, "exercise"));
  }

  if (durationMs > 0) {
    parts.push(formatDuration(durationMs));
  }

  return parts.length > 0
    ? parts.join(" · ")
    : `${plural(workout.exercises.length, "exercise")} completed today.`;
}

function PulsingPip() {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (process.env.NODE_ENV === "test") return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.4,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  return (
    <View style={styles.pipContainer}>
      <Animated.View
        style={[
          styles.pipGlow,
          {
            opacity: pulse,
            transform: [{ scale: pulse }],
          },
        ]}
      />
      <View style={styles.pipDot} />
    </View>
  );
}

export function WorkoutCard({
  workout,
  plannedDay,
  finishedToday,
  isRestDay = false,
}: WorkoutCardProps) {
  const active = workout ?? null;

  // 1. ACTIVE WORKOUT
  if (active) {
    const display = describeWorkout(active);
    return (
      <Card tone="forge" style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.eyebrowGroup}>
            <PulsingPip />
            <Text style={styles.eyebrowActive}>{"TODAY'S WORKOUT"}</Text>
          </View>
          <View style={styles.liveTag}>
            <Text style={styles.liveTagText}>IN PROGRESS</Text>
          </View>
        </View>

        <Text style={styles.title}>{display.title}</Text>
        <Text style={styles.message}>{display.message}</Text>

        <Pressable
          style={styles.actionButton}
          onPress={() => router.navigate("/workouts")}
          accessibilityRole="button"
          accessibilityLabel="Resume workout"
        >
          <Play size={18} color={Q.color.bg} fill={Q.color.bg} />
          <Text style={styles.actionButtonText}>Resume workout</Text>
        </Pressable>
      </Card>
    );
  }

  // 2. FINISHED WORKOUT TODAY (and no active workout)
  if (finishedToday) {
    const statsMessage = describeFinishedWorkout(finishedToday);
    return (
      <Card tone="forge" style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.eyebrowGroup}>
            <CheckCircle2 size={16} color={Q.accent.sage} />
            <Text style={styles.eyebrowDone}>WORKOUT COMPLETE</Text>
          </View>
        </View>

        <Text style={styles.title}>{finishedToday.name || "Workout session"}</Text>
        <Text style={styles.message}>{statsMessage}</Text>

        {plannedDay && (
          <Text style={styles.quietNextText}>
            {`Up next: ${plannedDay.name} · tomorrow`}
          </Text>
        )}

        <Pressable
          style={styles.secondaryButton}
          onPress={() => router.navigate("/workouts")}
          accessibilityRole="button"
          accessibilityLabel="View workout"
        >
          <Text style={styles.secondaryButtonText}>View</Text>
        </Pressable>
      </Card>
    );
  }

  // 3. REST DAY
  if (isRestDay && !plannedDay) {
    return (
      <Card tone="forge" style={styles.card}>
        <Text style={styles.eyebrow}>REST & RECOVERY</Text>
        <Text style={styles.title}>Rest day</Text>
        <Text style={styles.message}>
          Recovery is where muscle grows. Prioritize protein, hydration, and 8 hours of sleep.
        </Text>

        <Pressable
          style={styles.secondaryButton}
          onPress={() => router.navigate("/workouts")}
          accessibilityRole="button"
          accessibilityLabel="Open workouts"
        >
          <Text style={styles.secondaryButtonText}>Open workouts</Text>
        </Pressable>
      </Card>
    );
  }

  // 4. PLANNED DAY OR IDLE
  const display = plannedDay
    ? {
        title: plannedDay.name,
        message: `${exerciseCount(plannedDay)} ready — start from Workouts.`,
      }
    : {
        title: "No workout yet",
        message: "Start today's session to build momentum.",
      };

  return (
    <Card tone="forge" style={styles.card}>
      <Text style={styles.eyebrow}>WORKOUT SCHEDULED</Text>
      <Text style={styles.title}>{display.title}</Text>
      <Text style={styles.message}>{display.message}</Text>

      <Pressable
        style={styles.actionButton}
        onPress={() => router.navigate("/workouts")}
        accessibilityRole="button"
        accessibilityLabel="Open workouts"
      >
        <Dumbbell size={18} color={Q.color.bg} />
        <Text style={styles.actionButtonText}>
          {plannedDay ? "Start workout" : "Create a plan"}
        </Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: Spacing.two,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.one,
  },
  eyebrowGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pipContainer: {
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  pipGlow: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: alpha(Q.accent.ember, 0.4),
  },
  pipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Q.accent.ember,
  },
  eyebrow: {
    color: HOME.mute,
    fontSize: Typography.caption,
    letterSpacing: 1.5,
    fontWeight: "600",
    marginBottom: Spacing.one,
  },
  eyebrowActive: {
    color: Q.accent.ember,
    fontSize: Typography.caption,
    letterSpacing: 1.5,
    fontWeight: "700",
  },
  eyebrowDone: {
    color: Q.accent.sage,
    fontSize: Typography.caption,
    letterSpacing: 1.5,
    fontWeight: "700",
  },
  liveTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: alpha(Q.accent.ember, 0.15),
    borderWidth: 1,
    borderColor: alpha(Q.accent.ember, 0.3),
  },
  liveTagText: {
    color: Q.accent.ember,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
  },
  title: {
    color: HOME.ink,
    fontSize: Typography.h2,
    fontWeight: "600",
  },
  message: {
    color: HOME.mute,
    fontSize: Typography.body,
    marginTop: Spacing.one,
    lineHeight: 22,
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: Spacing.two,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: HOME.acc,
    paddingHorizontal: Spacing.three,
  },
  actionButtonText: {
    color: Q.color.bg,
    fontSize: 15,
    fontWeight: "600",
  },
  secondaryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: Spacing.two,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: HOME.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HOME.line,
    paddingHorizontal: Spacing.three,
  },
  secondaryButtonText: {
    color: HOME.ink,
    fontSize: 15,
    fontWeight: "500",
  },
  quietNextText: {
    color: HOME.dim,
    fontSize: Typography.caption,
    marginTop: Spacing.one,
  },
});