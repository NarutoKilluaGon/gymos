import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ExperimentNotebookCard } from "@/components/compass/experiment-notebook-card";
import { Q } from "@/constants/quiet";
import type {
  PatternCard,
  StoryEntry,
  YourWeekModel,
  YouVsYouModel,
} from "@/services/compass/v2-builders";
import type { Experiment, TargetItem } from "@/types/experiments";

const WEEK_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

export function TargetsAndExperimentsSection({
  targets,
  experiments,
  today,
  onPressTarget,
  onNewExperiment,
  onEndEarly,
  onAdoptExperiment,
  onRevertExperiment,
  onRerunExperiment,
}: {
  targets: readonly TargetItem[];
  experiments: readonly Experiment[];
  today: string;
  onPressTarget: (key: TargetItem["key"]) => void;
  onNewExperiment: () => void;
  onEndEarly: (exp: Experiment) => void;
  onAdoptExperiment: (exp: Experiment) => void;
  onRevertExperiment: (exp: Experiment) => void;
  onRerunExperiment: (exp: Experiment) => void;
}) {
  const running = experiments.filter((e) => e.status === "running");
  const finishedUnresolved = experiments.filter((e) => e.status === "finished" && !e.resolution);

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionLabel}>Targets and experiments</Text>
        <Pressable accessibilityRole="button" onPress={onNewExperiment} hitSlop={8}>
          <Text style={styles.linkBrass}>+ New experiment</Text>
        </Pressable>
      </View>

      <View style={styles.list}>
        {targets.map((t) => {
          const accent = Q.accent[t.moduleDot];
          const isExp = t.source === "experiment";
          return (
            <Pressable
              key={t.key}
              accessibilityRole="button"
              accessibilityLabel={`${t.label}: ${t.value} ${t.unit}`}
              onPress={() => onPressTarget(t.key)}
              style={[
                styles.targetRow,
                isExp && styles.targetRowExperiment,
              ]}
            >
              <View style={styles.targetLeft}>
                <View style={[styles.dot, { backgroundColor: accent }]} />
                <View style={{ flex: 1 }}>
                  <View style={styles.targetTitleRow}>
                    <Text style={styles.rowTitle}>{t.label}</Text>
                    {isExp ? (
                      <Text style={styles.experimentTag}>Experiment</Text>
                    ) : null}
                  </View>
                  {isExp && t.pausedValue !== undefined ? (
                    <Text style={styles.rowMeta}>
                      {`Your usual ${t.pausedValue} ${t.unit} is paused, not deleted.`}
                    </Text>
                  ) : null}
                </View>
              </View>
              <Text style={styles.rowNum}>{`${t.value} ${t.unit}`}</Text>
            </Pressable>
          );
        })}
      </View>

      {running.map((exp, idx) => (
        <ExperimentNotebookCard
          key={exp.id}
          experiment={exp}
          index={idx}
          today={today}
          onEndEarly={() => onEndEarly(exp)}
        />
      ))}
      {finishedUnresolved.map((exp, idx) => (
        <ExperimentNotebookCard
          key={exp.id}
          experiment={exp}
          index={running.length + idx}
          today={today}
          onAdopt={() => onAdoptExperiment(exp)}
          onRevert={() => onRevertExperiment(exp)}
          onRerun={() => onRerunExperiment(exp)}
        />
      ))}
    </View>
  );
}

export function YouVsYouSection({
  model,
  weeksAgo,
  onSelectWeeks,
}: {
  model: YouVsYouModel;
  weeksAgo: number;
  onSelectWeeks: (w: number) => void;
}) {
  const presets = [
    { label: "4w", value: 4 },
    { label: "8w", value: 8 },
    { label: "3m", value: 13 },
    { label: "Start", value: 26 },
  ];

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionLabel}>You vs you</Text>
        <View style={styles.presetRow}>
          {presets.map((p) => {
            const active = weeksAgo === p.value;
            return (
              <Pressable
                key={p.label}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => onSelectWeeks(p.value)}
                hitSlop={6}
                style={[styles.presetChip, active && styles.presetChipActive]}
              >
                <Text style={[styles.presetText, active && styles.presetTextActive]}>
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Text style={styles.rowMeta}>{`Compared with ${model.compareDate}`}</Text>

      {model.hero ? <Text style={styles.heroText}>{model.hero}</Text> : null}

      {model.rows.map((r) => (
        <View key={r.key} style={styles.yvyRow}>
          <View style={styles.targetLeft}>
            <View style={[styles.dot, { backgroundColor: Q.accent[r.moduleDot] }]} />
            <Text style={styles.rowTitle}>{r.label}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.rowNum}>{r.nowFormatted}</Text>
            <Text style={styles.rowMeta}>{r.thenText}</Text>
          </View>
        </View>
      ))}

      {model.unlockHints.length > 0 ? (
        <Text style={styles.rowMeta}>{model.unlockHints.join(". ")}</Text>
      ) : null}

      <Text style={styles.trustLine}>{model.trustLine}</Text>
      <Text style={styles.footerNote}>These are your own numbers. Nothing here is a score.</Text>
    </View>
  );
}

export function PatternsSection({
  patterns,
  onTryPattern,
}: {
  patterns: readonly PatternCard[];
  onTryPattern: (p: PatternCard) => void;
}) {
  if (patterns.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>Patterns</Text>
      {patterns.map((p) => (
        <View key={p.id} style={styles.patternRow}>
          <Text style={styles.patternSentence}>{p.sentence}</Text>
          <View style={styles.patternFooter}>
            <Text style={styles.rowMeta}>{p.evidence}</Text>
            <Pressable accessibilityRole="button" onPress={() => onTryPattern(p)} hitSlop={8}>
              <Text style={styles.linkBrass}>Try it for 14 days</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

export function YourWeekSection({
  model,
  onShare,
}: {
  model: YourWeekModel;
  onShare: () => void;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionLabel}>Your week</Text>
        <Pressable accessibilityRole="button" onPress={onShare} hitSlop={8}>
          <Text style={styles.linkBrass}>Share</Text>
        </Pressable>
      </View>
      <Text style={styles.weekTitle}>{model.title}</Text>
      <View style={styles.tilesGrid}>
        {model.tiles.map((t) => (
          <View
            key={t.key}
            style={[styles.tile, { backgroundColor: Q.tint[t.accent] }]}
          >
            <Text style={[styles.tileLabel, { color: Q.accent[t.accent] }]}>{t.label}</Text>
            <Text style={styles.tileValue}>{t.value}</Text>
            <Text style={styles.rowMeta}>{t.note}</Text>
          </View>
        ))}
      </View>
      <View style={styles.weekStrip}>
        {WEEK_LABELS.map((lbl, idx) => {
          const done = model.weekDays.includes(idx);
          return (
            <View key={`${lbl}-${idx}`} style={styles.weekDayCell}>
              <View
                style={[
                  styles.weekDot,
                  done ? { backgroundColor: Q.accent.ember, borderColor: Q.accent.ember } : null,
                ]}
              />
              <Text style={styles.rowMeta}>{lbl}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function YourStorySection({
  entries,
}: {
  entries: readonly StoryEntry[];
}) {
  if (entries.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>Your story</Text>
      <View style={styles.storyList}>
        {entries.map((entry) => (
          <View key={entry.id} style={styles.storyRow}>
            <View style={styles.storySpineCol}>
              <View style={[styles.storyNode, { backgroundColor: Q.accent[entry.accent] }]} />
              <View style={styles.storyLine} />
            </View>
            <View style={styles.storyBody}>
              <View style={styles.storyMetaRow}>
                <Text style={[styles.storyChip, { color: Q.accent[entry.accent] }]}>
                  {entry.chip}
                </Text>
                <Text style={styles.rowMeta}>{entry.date}</Text>
              </View>
              <Text style={[styles.rowTitle, entry.quote && styles.quoteText]}>
                {entry.quote ? `“${entry.title}”` : entry.title}
              </Text>
              {entry.dataLine ? <Text style={styles.rowMeta}>{entry.dataLine}</Text> : null}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Q.space[3],
    paddingTop: Q.space[5],
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: Q.space[2],
  },
  sectionLabel: { ...Q.type.captionMedium, color: Q.color.mute },
  linkBrass: { ...Q.type.captionMedium, color: Q.accent.brass },
  list: { gap: Q.space[2] },
  targetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: Q.space[3],
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    gap: Q.space[3],
  },
  targetRowExperiment: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: Q.accent.orchid,
    borderRadius: Q.radius.md,
    paddingHorizontal: Q.space[3],
    backgroundColor: Q.tint.orchid,
  },
  targetLeft: { flexDirection: "row", alignItems: "center", gap: Q.space[2], flex: 1 },
  targetTitleRow: { flexDirection: "row", alignItems: "center", gap: Q.space[2] },
  dot: { width: 8, height: 8, borderRadius: 4 },
  experimentTag: { ...Q.type.micro, color: Q.accent.orchid },
  rowTitle: { ...Q.type.bodyMedium, color: Q.color.ink },
  rowNum: { ...Q.type.numSmall, color: Q.color.ink },
  rowMeta: { ...Q.type.caption, color: Q.color.mute },
  presetRow: { flexDirection: "row", gap: 6 },
  presetChip: {
    borderWidth: 1,
    borderColor: Q.color.line,
    borderRadius: Q.radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  presetChipActive: { borderColor: Q.accent.brass, backgroundColor: Q.tint.brass },
  presetText: { ...Q.type.caption, color: Q.color.mute },
  presetTextActive: { color: Q.accent.brass },
  heroText: { ...Q.type.bodyLarge, color: Q.accent.brass },
  yvyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: Q.space[2],
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  trustLine: { ...Q.type.caption, color: Q.color.mute },
  footerNote: { ...Q.type.caption, color: Q.color.mute },
  patternRow: {
    paddingVertical: Q.space[2],
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    gap: 4,
  },
  patternSentence: { ...Q.type.body, color: Q.color.ink },
  patternFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  weekTitle: { ...Q.type.title, color: Q.color.ink },
  tilesGrid: { flexDirection: "row", flexWrap: "wrap", gap: Q.space[2] },
  tile: {
    width: "48%",
    borderRadius: Q.radius.md,
    padding: Q.space[3],
    gap: 2,
  },
  tileLabel: { ...Q.type.captionMedium },
  tileValue: { ...Q.type.numLarge, color: Q.color.ink },
  weekStrip: { flexDirection: "row", justifyContent: "space-between", paddingTop: 4 },
  weekDayCell: { alignItems: "center", gap: 4 },
  weekDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
  },
  storyList: { gap: Q.space[3] },
  storyRow: { flexDirection: "row", gap: Q.space[3] },
  storySpineCol: { alignItems: "center", width: 12 },
  storyNode: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  storyLine: { flex: 1, width: 1, backgroundColor: Q.color.line, marginTop: 4 },
  storyBody: { flex: 1, gap: 2, paddingBottom: Q.space[2] },
  storyMetaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  storyChip: { ...Q.type.micro },
  quoteText: { borderLeftWidth: 2, borderLeftColor: Q.accent.brass, paddingLeft: 8 },
});
