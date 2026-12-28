import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, Pattern, Rect } from "react-native-svg";

import { Q } from "@/constants/quiet";
import {
  MEASURE_LABELS,
  type VerdictResult,
} from "@/services/experiments/verdict";
import type { Experiment } from "@/types/experiments";
import { addDaysToKey, getTodayKey } from "@/utils/date";

function accentForTarget(key: Experiment["targetKey"]): string {
  switch (key) {
    case "protein":
      return Q.accent.sage;
    case "steps":
      return Q.accent.periwinkle;
    case "water":
      return Q.accent.cyan;
    case "sleep":
      return Q.accent.orchid;
    case "trainingDays":
      return Q.accent.ember;
    case "supplement":
      return Q.accent.sand;
  }
}

function tintForTarget(key: Experiment["targetKey"]): string {
  switch (key) {
    case "protein":
      return Q.tint.sage;
    case "steps":
      return Q.tint.periwinkle;
    case "water":
      return Q.tint.cyan;
    case "sleep":
      return Q.tint.orchid;
    case "trainingDays":
      return Q.tint.ember;
    case "supplement":
      return Q.tint.sand;
  }
}

function labelForTarget(key: Experiment["targetKey"]): string {
  switch (key) {
    case "trainingDays":
      return "Training days";
    default:
      return key[0]!.toUpperCase() + key.slice(1);
  }
}

export function ExperimentNotebookCard({
  experiment,
  index,
  verdictResult,
  today = getTodayKey(),
  onEndEarly,
  onAddLabNote,
  onAdopt,
  onRevert,
  onRerun,
}: {
  experiment: Experiment;
  index: number;
  verdictResult?: VerdictResult | null;
  today?: string;
  onEndEarly?: () => void;
  onAddLabNote?: () => void;
  onAdopt?: () => void;
  onRevert?: () => void;
  onRerun?: () => void;
}) {
  const accent = accentForTarget(experiment.targetKey);
  const tint = tintForTarget(experiment.targetKey);
  const title = `${labelForTarget(experiment.targetKey)}: ${experiment.from} → ${experiment.to}`;
  const elapsedDays = Math.max(
    1,
    Math.min(
      experiment.plannedDays,
      Math.round(
        (new Date(`${today}T12:00:00`).getTime() -
          new Date(`${experiment.startedOn}T12:00:00`).getTime()) /
          86_400_000,
      ) + 1,
    ),
  );
  const endDate = addDaysToKey(experiment.startedOn, experiment.plannedDays - 1);
  const segments = Math.min(28, experiment.plannedDays);
  const filledSegments = Math.round((elapsedDays / experiment.plannedDays) * segments);
  const isFinished = experiment.status === "finished";
  const betterResult =
    verdictResult?.verdict === "supported" || verdictResult?.verdict === "supported-little";

  return (
    <View
      style={[
        styles.card,
        {
          borderColor: accent,
          backgroundColor: tint,
        },
      ]}
    >
      {/* Flat SVG dot-grid background (no gradients) */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern
              id={`exp-dots-${experiment.id}`}
              width="14"
              height="14"
              patternUnits="userSpaceOnUse"
            >
              <Circle cx="2" cy="2" r="0.8" fill={Q.color.lineStrong} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#exp-dots-${experiment.id})`} />
        </Svg>
      </View>

      <View style={styles.headerRow}>
        <Text style={[styles.eyebrow, { color: accent }]}>
          {`Experiment ${String(index + 1).padStart(2, "0")}, ${experiment.status}`}
        </Text>
        {isFinished && verdictResult ? (
          <View style={[styles.stamp, { borderColor: accent }]}>
            <Text style={[styles.stampText, { color: accent }]}>{verdictResult.label}</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.title}>{title}</Text>

      {experiment.hypothesis ? (
        <View style={styles.hypothesisBox}>
          <Text style={styles.metaLabel}>Hypothesis</Text>
          <Text style={styles.hypothesisText}>{experiment.hypothesis}</Text>
        </View>
      ) : null}

      <Text style={styles.metaText}>
        {`Watching: ${experiment.watch.map((m) => MEASURE_LABELS[m]).join(" · ")}`}
      </Text>

      {!isFinished ? (
        <>
          <View style={styles.ruler} accessibilityLabel={`Day ${elapsedDays} of ${experiment.plannedDays}`}>
            {Array.from({ length: segments }, (_, i) => (
              <View
                key={i}
                style={[
                  styles.rulerSeg,
                  {
                    backgroundColor: i < filledSegments ? accent : Q.color.line,
                  },
                ]}
              />
            ))}
          </View>
          <Text style={styles.metaNum}>
            {`Day ${elapsedDays} of ${experiment.plannedDays}, ends ${endDate}`}
          </Text>
          <Text style={styles.metaText}>
            {`Your usual ${experiment.from} is paused, not deleted.`}
          </Text>
          <View style={styles.actionsRow}>
            {onAddLabNote ? (
              <Pressable accessibilityRole="button" onPress={onAddLabNote} hitSlop={8}>
                <Text style={[styles.linkText, { color: accent }]}>+ Lab note</Text>
              </Pressable>
            ) : null}
            {onEndEarly ? (
              <Pressable accessibilityRole="button" onPress={onEndEarly} hitSlop={8}>
                <Text style={styles.linkMute}>End early</Text>
              </Pressable>
            ) : null}
          </View>
        </>
      ) : (
        <>
          {verdictResult ? (
            <Text style={styles.verdictSummary}>{verdictResult.summary}</Text>
          ) : null}
          <View style={styles.resultButtons}>
            {onAdopt ? (
              <Pressable
                accessibilityRole="button"
                onPress={onAdopt}
                style={[
                  styles.resultBtn,
                  betterResult
                    ? { backgroundColor: accent, borderColor: accent }
                    : styles.resultBtnOutline,
                ]}
              >
                <Text
                  style={[
                    styles.resultBtnText,
                    { color: betterResult ? Q.color.bg : Q.color.ink },
                  ]}
                >
                  {`Make ${experiment.to} my target`}
                </Text>
              </Pressable>
            ) : null}
            {onRevert ? (
              <Pressable
                accessibilityRole="button"
                onPress={onRevert}
                style={[
                  styles.resultBtn,
                  !betterResult
                    ? { backgroundColor: accent, borderColor: accent }
                    : styles.resultBtnOutline,
                ]}
              >
                <Text
                  style={[
                    styles.resultBtnText,
                    { color: !betterResult ? Q.color.bg : Q.color.ink },
                  ]}
                >
                  {`Go back to ${experiment.from}`}
                </Text>
              </Pressable>
            ) : null}
            {onRerun ? (
              <Pressable accessibilityRole="button" onPress={onRerun} hitSlop={8}>
                <Text style={[styles.linkText, { color: accent, textAlign: "center" }]}>
                  Run it again, longer
                </Text>
              </Pressable>
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: Q.radius.lg,
    padding: Q.space[4],
    gap: Q.space[2],
    overflow: "hidden",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: Q.space[2],
  },
  eyebrow: { ...Q.type.captionMedium },
  stamp: {
    borderWidth: 1,
    borderRadius: Q.radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
    transform: [{ rotate: "-2deg" }],
  },
  stampText: { ...Q.type.micro },
  title: { ...Q.type.title, color: Q.color.ink },
  hypothesisBox: { gap: 2 },
  metaLabel: { ...Q.type.micro, color: Q.color.mute },
  hypothesisText: { ...Q.type.body, color: Q.color.ink },
  metaText: { ...Q.type.caption, color: Q.color.mute },
  metaNum: { ...Q.type.numSmall, color: Q.color.ink },
  ruler: { flexDirection: "row", gap: 3, marginTop: 4 },
  rulerSeg: { flex: 1, height: 6, borderRadius: 2 },
  actionsRow: { flexDirection: "row", gap: Q.space[5], paddingTop: 4 },
  linkText: { ...Q.type.bodyMedium },
  linkMute: { ...Q.type.bodyMedium, color: Q.color.mute },
  verdictSummary: { ...Q.type.body, color: Q.color.ink },
  resultButtons: { gap: Q.space[2], paddingTop: 4 },
  resultBtn: {
    borderWidth: 1,
    borderRadius: Q.radius.md,
    paddingVertical: Q.space[3],
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  resultBtnOutline: {
    borderColor: Q.color.lineStrong,
    backgroundColor: Q.color.bg,
  },
  resultBtnText: { ...Q.type.bodyMedium },
});
