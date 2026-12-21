import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { X } from "lucide-react-native";

import { Q } from "@/constants/quiet";
import {
  logSleepSession,
  sleepWindowFor,
  updateSleepSession,
  type SleepLogInput,
} from "@/storage/repositories/sleep";
import type { SleepSession } from "@/types/gymos";
import {
  addDaysToKey,
  dateKeyFromTimestamp,
  getTodayKey,
} from "@/utils/date";

type SleepSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Called after a new night is saved or an existing one is edited. */
  onSaved?: (session: SleepSession) => void;
  /** Edit an existing night instead of logging a new one. */
  initial?: SleepSession | null;
  /** The evening to prefill for a new entry (defaults to last night). */
  defaultDateKey?: string;
};

const TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function timeFromIso(iso: string | undefined): string {
  if (!iso) return "";

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function normalizeTime(value: string): string | null {
  const match = TIME_PATTERN.exec(value.trim());
  if (!match) return null;

  return `${pad(Number(match[1]))}:${match[2]}`;
}

function formatDuration(durationMs: number): string {
  const totalMin = Math.round(durationMs / 60_000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;

  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} h`;

  return `${hours} h ${mins} min`;
}

function formatNightLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00`);

  return date.toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** The live window for the entered times, or null while they are invalid. */
function previewWindow(
  dateKey: string,
  bedtime: string,
  wakeTime: string,
): { durationMs: number } | null {
  const start = normalizeTime(bedtime);
  const wake = normalizeTime(wakeTime);

  if (!start || !wake) return null;

  const { startedAt, endedAt } = sleepWindowFor({
    dateKey,
    bedtime: start,
    wakeTime: wake,
  });
  const durationMs =
    new Date(endedAt).getTime() - new Date(startedAt).getTime();

  return durationMs > 0 && durationMs < 24 * 3_600_000 ? { durationMs } : null;
}

function SleepForm({
  initial,
  defaultDateKey,
  onSaved,
}: {
  initial?: SleepSession | null;
  defaultDateKey: string;
  onSaved: (session: SleepSession) => void;
}) {
  const [dateKey, setDateKey] = useState(
    () => (initial ? dateKeyFromTimestamp(initial.startedAt) : null) ?? defaultDateKey,
  );
  const [bedtime, setBedtime] = useState(() =>
    initial ? timeFromIso(initial.startedAt) : "23:00",
  );
  const [wakeTime, setWakeTime] = useState(() =>
    initial ? timeFromIso(initial.endedAt) : "07:00",
  );
  const [quality, setQuality] = useState<SleepSession["quality"] | undefined>(
    initial?.quality,
  );
  const [rested, setRested] = useState<boolean | undefined>(initial?.rested);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = previewWindow(dateKey, bedtime, wakeTime);

  async function handleSave() {
    if (saving) return;

    const start = normalizeTime(bedtime);
    const wake = normalizeTime(wakeTime);

    if (!start || !wake) {
      setError("Use 24-hour times, like 23:15 and 06:45");
      return;
    }

    if (!preview) {
      setError("Wake time must be after bedtime");
      return;
    }

    const input: SleepLogInput = {
      dateKey,
      bedtime: start,
      wakeTime: wake,
      ...(quality !== undefined ? { quality } : {}),
      ...(rested !== undefined ? { rested } : {}),
    };

    setSaving(true);
    setError(null);

    try {
      const saved = initial
        ? await updateSleepSession(initial.id, input)
        : await logSleepSession(input);

      if (!saved) {
        setError("That session could not be updated");
        return;
      }

      await Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      );
      onSaved(saved);
    } catch {
      setError("Couldn't save this night");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.body}>
      <Text style={styles.label}>Night of</Text>
      <View style={styles.dateRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous night"
          onPress={() => setDateKey((key) => addDaysToKey(key, -1))}
          hitSlop={8}
          style={styles.dateStep}
        >
          <Text style={styles.dateStepText}>‹</Text>
        </Pressable>

        <Text style={styles.dateValue}>{formatNightLabel(dateKey)}</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next night"
          onPress={() => setDateKey((key) => addDaysToKey(key, 1))}
          hitSlop={8}
          style={styles.dateStep}
        >
          <Text style={styles.dateStepText}>›</Text>
        </Pressable>
      </View>

      <View style={styles.timeRow}>
        <View style={styles.timeField}>
          <Text style={styles.label}>Bedtime</Text>
          <TextInput
            value={bedtime}
            onChangeText={(value) => {
              setBedtime(value);
              setError(null);
            }}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            style={styles.input}
            placeholder="23:00"
            placeholderTextColor={Q.color.mute}
            accessibilityLabel="Bedtime"
          />
        </View>

        <View style={styles.timeField}>
          <Text style={styles.label}>Wake</Text>
          <TextInput
            value={wakeTime}
            onChangeText={(value) => {
              setWakeTime(value);
              setError(null);
            }}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            style={styles.input}
            placeholder="07:00"
            placeholderTextColor={Q.color.mute}
            accessibilityLabel="Wake time"
          />
        </View>
      </View>

      <Text style={styles.duration}>
        {preview
          ? formatDuration(preview.durationMs)
          : "Enter both times to see the duration"}
      </Text>

      <Text style={styles.label}>Quality (optional)</Text>
      <View style={styles.qualityRow}>
        {([1, 2, 3, 4, 5] as const).map((value) => {
          const selected = quality === value;

          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={`Quality ${value}`}
              accessibilityState={{ selected }}
              onPress={() => setQuality(selected ? undefined : value)}
              hitSlop={6}
              style={[
                styles.qualityDot,
                selected && styles.qualityDotSelected,
              ]}
            />
          );
        })}
      </View>

      <Text style={styles.label}>Rested? (optional)</Text>
      <View style={styles.chipRow}>
        {[
          { label: "Rested", value: true },
          { label: "Not rested", value: false },
        ].map((option) => {
          const selected = rested === option.value;

          return (
            <Pressable
              key={option.label}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={() => setRested(selected ? undefined : option.value)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        onPress={handleSave}
        disabled={saving}
        style={[styles.saveButton, saving && styles.saveButtonDisabled]}
        accessibilityRole="button"
        accessibilityLabel={initial ? "Save changes" : "Save sleep"}
      >
        <Text style={styles.saveText}>
          {saving ? "Saving…" : initial ? "Save changes" : "Save sleep"}
        </Text>
      </Pressable>

      <Text style={styles.privacy}>
        GymOS logs what you enter. It does not detect sleep automatically.
      </Text>
    </View>
  );
}

export function SleepSheet({
  visible,
  onClose,
  onSaved,
  initial,
  defaultDateKey,
}: SleepSheetProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.modal}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {initial ? "Edit sleep" : "Log last night"}
            </Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close sleep"
              onPress={onClose}
              style={styles.closeButton}
              hitSlop={8}
            >
              <X size={22} color={Q.color.mute} />
            </Pressable>
          </View>

          {/* Mounted only while open, so every open starts clean. */}
          {visible ? (
            <SleepForm
              initial={initial}
              defaultDateKey={defaultDateKey ?? addDaysToKey(getTodayKey(), -1)}
              onSaved={(session) => {
                onSaved?.(session);
                onClose();
              }}
            />
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modal: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },
  sheet: {
    backgroundColor: Q.color.surface,
    borderTopLeftRadius: Q.radius.lg,
    borderTopRightRadius: Q.radius.lg,
    paddingHorizontal: Q.space[5],
    paddingTop: Q.space[4],
    paddingBottom: Q.space[6],
    borderTopWidth: 1,
    borderColor: Q.color.line,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Q.space[4],
  },
  title: {
    fontFamily: Q.font.displayMedium,
    fontSize: 20,
    lineHeight: 26,
    color: Q.color.ink,
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    gap: Q.space[2],
  },
  label: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    color: Q.color.mute,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
  },
  dateStep: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  dateStepText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 22,
    color: Q.color.ink,
  },
  dateValue: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    color: Q.color.ink,
  },
  timeRow: {
    flexDirection: "row",
    gap: Q.space[3],
  },
  timeField: {
    flex: 1,
    gap: Q.space[1],
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: Q.radius.sm,
    paddingHorizontal: Q.space[3],
    fontFamily: Q.font.displaySemiBold,
    fontSize: 22,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  duration: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
    marginBottom: Q.space[2],
  },
  qualityRow: {
    flexDirection: "row",
    gap: Q.space[3],
    marginBottom: Q.space[2],
  },
  qualityDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
  },
  qualityDotSelected: {
    backgroundColor: Q.accent.orchid,
    borderColor: Q.accent.orchid,
  },
  chipRow: {
    flexDirection: "row",
    gap: Q.space[2],
    marginBottom: Q.space[2],
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: Q.space[3],
    borderRadius: Q.radius.full,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  chipSelected: {
    borderColor: Q.accent.orchid,
  },
  chipText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
  },
  chipTextSelected: {
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
  },
  error: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.accent.red,
  },
  saveButton: {
    marginTop: Q.space[2],
    minHeight: 52,
    backgroundColor: Q.color.ink,
    borderRadius: Q.radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.bg,
  },
  privacy: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    lineHeight: 15,
    color: Q.color.mute,
    marginTop: Q.space[2],
    textAlign: "center",
  },
});
