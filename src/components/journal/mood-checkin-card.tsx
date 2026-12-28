import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Q } from "@/constants/quiet";
import { getMoodCheckIn, saveMoodCheckIn } from "@/storage/repositories/mood";
import type { DailyMoodCheckIn } from "@/types/experiments";
import { getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

const MOODS: { id: DailyMoodCheckIn["mood"]; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "meh", label: "Meh" },
  { id: "okay", label: "Okay" },
  { id: "good", label: "Good" },
  { id: "great", label: "Great" },
];

const ENERGIES: { id: NonNullable<DailyMoodCheckIn["energy"]>; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "steady", label: "Steady" },
  { id: "charged", label: "Charged" },
];

const TAGS = ["Sore", "Stressed", "Social", "Tired", "Focused"] as const;

export function MoodCheckInCard({ date = getTodayKey() }: { date?: string }) {
  const [mood, setMood] = useState<DailyMoodCheckIn["mood"] | null>(null);
  const [energy, setEnergy] = useState<DailyMoodCheckIn["energy"]>(undefined);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedToday, setSavedToday] = useState(false);

  useEffect(() => {
    let active = true;
    void getMoodCheckIn(date).then((existing) => {
      if (!active || !existing) return;
      setMood(existing.mood);
      setEnergy(existing.energy);
      setTags(existing.tags ?? []);
      setNote(existing.note ?? "");
      setSavedToday(true);
    });
    return () => {
      active = false;
    };
  }, [date]);

  const toggleTag = (t: string) => {
    setTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleSave = async () => {
    if (!mood || saving) return;
    setSaving(true);
    try {
      await saveMoodCheckIn({ date, mood, energy, tags, note });
      setSavedToday(true);
      showToast("Check-in saved", "success");
    } catch {
      showToast("Couldn't save check-in");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Daily check-in</Text>
        {savedToday ? <Text style={styles.saved}>Saved</Text> : null}
      </View>

      <Text style={styles.label}>Mood</Text>
      <View style={styles.row}>
        {MOODS.map((m) => {
          const active = mood === m.id;
          return (
            <Pressable
              key={m.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setMood(m.id)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Energy</Text>
      <View style={styles.row}>
        {ENERGIES.map((e) => {
          const active = energy === e.id;
          return (
            <Pressable
              key={e.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setEnergy(e.id)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {e.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Tags (optional)</Text>
      <View style={styles.row}>
        {TAGS.map((t) => {
          const active = tags.includes(t);
          return (
            <Pressable
              key={t}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => toggleTag(t)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {t}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Optional note..."
        placeholderTextColor={Q.color.mute}
        style={styles.input}
        accessibilityLabel="Check-in note"
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Save check-in"
        disabled={!mood || saving}
        onPress={() => void handleSave()}
        style={[styles.primaryBtn, (!mood || saving) && styles.primaryBtnDisabled]}
      >
        <Text style={styles.primaryBtnText}>{saving ? "Saving…" : "Save check-in"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: Q.space[4],
    marginTop: Q.space[3],
    marginBottom: Q.space[2],
    padding: Q.space[4],
    borderRadius: Q.radius.lg,
    backgroundColor: Q.tint.rose,
    borderWidth: 1,
    borderColor: Q.color.line,
    gap: Q.space[2],
  },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { ...Q.type.title, color: Q.accent.rose },
  saved: { ...Q.type.captionMedium, color: Q.color.mute },
  label: { ...Q.type.caption, color: Q.color.mute, marginTop: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: {
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: Q.radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 36,
    justifyContent: "center",
  },
  pillActive: {
    borderColor: Q.accent.rose,
    backgroundColor: Q.track.rose,
  },
  pillText: { ...Q.type.captionMedium, color: Q.color.ink },
  pillTextActive: { color: Q.accent.rose },
  input: {
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: Q.radius.md,
    paddingHorizontal: Q.space[3],
    paddingVertical: Q.space[2],
    color: Q.color.ink,
    marginTop: 4,
    ...Q.type.body,
  },
  primaryBtn: {
    backgroundColor: Q.accent.rose,
    borderRadius: Q.radius.md,
    paddingVertical: Q.space[3],
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
    marginTop: 4,
  },
  primaryBtnDisabled: { opacity: 0.5 },
  primaryBtnText: { ...Q.type.bodyMedium, color: Q.color.bg },
});
