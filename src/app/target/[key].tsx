import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { Screen } from "@/components/ds/screen";
import { Q } from "@/constants/quiet";
import {
  getEffectiveTarget,
  getTargetHistory,
  updateTargetValue,
} from "@/services/targets";
import type { TargetItem, TargetKey } from "@/types/experiments";
import { showToast } from "@/utils/toast";

const VALID_KEYS: readonly TargetKey[] = [
  "trainingDays",
  "calories",
  "protein",
  "steps",
  "water",
  "sleep",
];

function accentFor(dot: TargetItem["moduleDot"]): string {
  return Q.accent[dot];
}

export default function TargetDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ key?: string }>();
  const targetKey: TargetKey = VALID_KEYS.includes(params.key as TargetKey)
    ? (params.key as TargetKey)
    : "protein";

  const [target, setTarget] = useState<TargetItem | null>(null);
  const [history, setHistory] = useState<{ timestamp: string; from: unknown; to: unknown }[]>([]);
  const [editing, setEditing] = useState(false);
  const [inputVal, setInputVal] = useState("");

  const load = useCallback(async () => {
    const [t, h] = await Promise.all([
      getEffectiveTarget(targetKey),
      getTargetHistory(targetKey),
    ]);
    setTarget(t);
    setHistory(h);
    setInputVal(String(t.pausedValue ?? t.value));
  }, [targetKey]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const handleSave = async () => {
    const num = Number(inputVal);
    if (!Number.isFinite(num) || num <= 0) {
      showToast("Enter a valid number");
      return;
    }
    await updateTargetValue(targetKey, num);
    setEditing(false);
    showToast("Target updated", "success");
    await load();
  };

  if (!target) {
    return (
      <Screen>
        <Text style={styles.mute}>Loading target…</Text>
      </Screen>
    );
  }

  const accent = accentFor(target.moduleDot);
  const isExperimentable = target.key !== "calories";
  const sourceText =
    target.source === "auto"
      ? "Adjusts automatically"
      : target.source === "experiment"
        ? `Experiment active · your usual ${target.pausedValue} ${target.unit} is paused, not deleted.`
        : "Set by you";

  return (
    <Screen contentContainerStyle={styles.content}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => router.back()}
        style={styles.backRow}
        hitSlop={8}
      >
        <ChevronLeft size={18} color={Q.color.mute} />
        <Text style={styles.mute}>Back</Text>
      </Pressable>

      <View style={styles.header}>
        <View style={[styles.dot, { backgroundColor: accent }]} />
        <Text style={[styles.title, { color: accent }]}>{target.label}</Text>
      </View>

      <View style={styles.heroCard}>
        <Text style={[styles.heroValue, { color: accent }]}>
          {`${target.value} ${target.unit}`}
        </Text>
        <Text style={styles.sourceText}>{sourceText}</Text>
      </View>

      {editing ? (
        <View style={styles.editBox}>
          <Text style={styles.sectionLabel}>New value ({target.unit})</Text>
          <TextInput
            value={inputVal}
            onChangeText={setInputVal}
            keyboardType="decimal-pad"
            style={styles.input}
            placeholderTextColor={Q.color.mute}
            accessibilityLabel={`New ${target.label} target`}
          />
          <View style={styles.editActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel edit"
              onPress={() => setEditing(false)}
              style={styles.outlineBtn}
            >
              <Text style={styles.outlineBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save target"
              onPress={() => void handleSave()}
              style={[styles.primaryBtn, { backgroundColor: accent }]}
            >
              <Text style={styles.primaryBtnText}>Save</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.actionStack}>
          {target.key !== "trainingDays" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit target"
              onPress={() => setEditing(true)}
              style={styles.outlineBtn}
            >
              <Text style={styles.outlineBtnText}>Edit</Text>
            </Pressable>
          ) : null}

          {isExperimentable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Test a change"
              onPress={() => router.push(`/experiment/new?target=${target.key}` as never)}
              style={[styles.primaryBtn, { backgroundColor: accent }]}
            >
              <Text style={styles.primaryBtnText}>Test a change</Text>
            </Pressable>
          ) : (
            <Text style={styles.mute}>
              Calories adjust automatically and cannot be experimented on yet.
            </Text>
          )}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>History</Text>
        {history.length === 0 ? (
          <Text style={styles.mute}>No changes recorded yet.</Text>
        ) : (
          history.map((item, idx) => (
            <View key={`${item.timestamp}-${idx}`} style={styles.historyRow}>
              <Text style={styles.historyText}>
                {item.from !== null && item.from !== undefined
                  ? `Was ${String(item.from)} ${target.unit} until ${item.timestamp.slice(0, 10)}`
                  : `Set to ${String(item.to)} ${target.unit} on ${item.timestamp.slice(0, 10)}`}
              </Text>
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: Q.space[4] },
  backRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { ...Q.type.titleLarge },
  heroCard: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
    paddingVertical: Q.space[5],
    gap: 6,
  },
  heroValue: { ...Q.type.numDisplay },
  sourceText: { ...Q.type.body, color: Q.color.mute },
  editBox: { gap: Q.space[3] },
  editActions: { flexDirection: "row", gap: Q.space[3] },
  actionStack: { gap: Q.space[3] },
  input: {
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: Q.radius.md,
    paddingHorizontal: Q.space[3],
    paddingVertical: Q.space[3],
    color: Q.color.ink,
    ...Q.type.bodyLarge,
  },
  outlineBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: Q.radius.md,
    paddingVertical: Q.space[3],
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  outlineBtnText: { ...Q.type.bodyMedium, color: Q.color.ink },
  primaryBtn: {
    flex: 1,
    borderRadius: Q.radius.md,
    paddingVertical: Q.space[3],
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  primaryBtnText: { ...Q.type.bodyMedium, color: Q.color.bg },
  section: { gap: Q.space[2], paddingTop: Q.space[2] },
  sectionLabel: { ...Q.type.captionMedium, color: Q.color.mute },
  historyRow: {
    paddingVertical: Q.space[2],
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  historyText: { ...Q.type.body, color: Q.color.ink },
  mute: { ...Q.type.body, color: Q.color.mute },
});
