import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Q } from "@/constants/quiet";
import {
  getReadiness,
  setReadiness,
  type ReadinessEntry,
  type ReadinessLevel,
} from "@/storage/repositories/readiness";
import { addJournalEntry } from "@/storage/repositories/journal";
import type { JournalEntry } from "@/types/gymos";
import { showToast } from "@/utils/toast";

const OPTIONS: readonly { value: ReadinessLevel; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "steady", label: "Steady" },
  { value: "charged", label: "Charged" },
];

const MOOD_OPTIONS: readonly { value: NonNullable<JournalEntry["mood"]>; label: string }[] = [
  { value: "rough", label: "Rough" },
  { value: "tired", label: "Tired" },
  { value: "okay", label: "Okay" },
  { value: "good", label: "Good" },
  { value: "great", label: "Great" },
];

export function ReadinessChip() {
  const [entry, setEntry] = useState<ReadinessEntry | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [mood, setMood] = useState<NonNullable<JournalEntry["mood"]> | null>(null);
  const [moodExpanded, setMoodExpanded] = useState(false);

  useEffect(() => {
    let mounted = true;
    void getReadiness()
      .then((res) => {
        if (mounted) setEntry(res);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const pick = async (level: ReadinessLevel) => {
    try {
      const saved = await setReadiness(level);
      setEntry(saved);
      setExpanded(false);
    } catch {
      // Non-fatal
    }
  };

  const pickMood = async (value: NonNullable<JournalEntry["mood"]>) => {
    setMood(value);
    setMoodExpanded(false);
    try {
      await addJournalEntry(`Daily mood check-in: ${value}`, value);
      showToast("Mood logged to Journal", "success");
    } catch {
      // Non-fatal
    }
  };

  const energyBlock =
    entry && !expanded ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Today's readiness: ${OPTIONS.find((o) => o.value === entry.level)?.label ?? entry.level}. Tap to change`}
        onPress={() => setExpanded(true)}
        style={styles.collapsed}
      >
        <Text style={styles.eyebrow}>Energy</Text>
        <Text style={styles.value}>{`${OPTIONS.find((o) => o.value === entry.level)?.label ?? entry.level} · Change`}</Text>
      </Pressable>
    ) : (
      <View style={styles.row}>
        <Text style={styles.eyebrow}>Energy</Text>
        <View style={styles.pills}>
          {OPTIONS.map((opt) => {
            const active = entry?.level === opt.value;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => void pick(opt.value)}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );

  const moodBlock =
    mood && !moodExpanded ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Today's mood: ${mood}. Tap to change`}
        onPress={() => setMoodExpanded(true)}
        style={styles.collapsed}
      >
        <Text style={styles.eyebrow}>Mood</Text>
        <Text style={styles.value}>{`${mood.charAt(0).toUpperCase()}${mood.slice(1)} · Change`}</Text>
      </Pressable>
    ) : (
      <View style={styles.row}>
        <Text style={styles.eyebrow}>Mood</Text>
        <View style={styles.pills}>
          {MOOD_OPTIONS.map((opt) => {
            const active = mood === opt.value;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => void pickMood(opt.value)}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );

  return (
    <View>
      {energyBlock}
      {moodBlock}
    </View>
  );
}

const styles = StyleSheet.create({
  collapsed: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    gap: 10,
  },
  eyebrow: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  value: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.ink,
  },
  pills: {
    flexDirection: "row",
    gap: 6,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  pillActive: {
    borderColor: Q.color.ink,
  },
  pillText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.mute,
  },
  pillTextActive: {
    color: Q.color.ink,
  },
});
