import React, { useCallback, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Q } from "@/constants/quiet";
import { ModulePage } from "@/components/ds/module-page";
import { HeroStat } from "@/components/ds/hero-stat";
import { WeekBars, WeekDayBarData } from "@/components/ds/week-bars";
import { EntryList, EntryListItem } from "@/components/ds/entry-list";
import { SleepSheet } from "@/components/quick-add/sleep-sheet";
import {
  deleteSleepSession,
  endSleep,
  getAllSleep,
  restoreSleepSession,
  startSleep,
} from "@/storage/repositories/sleep";
import {
  getSleepTargetHours,
  setSleepTargetHours,
} from "@/storage/repositories/preferences";
import type { SleepSession } from "@/types/gymos";
import { addDaysToKey, dateKeyFromTimestamp, getTodayKey } from "@/utils/date";
import { showToast, showUndoToast } from "@/utils/toast";

function formatDuration(durationMs: number): string {
  const totalMin = Math.round(durationMs / 60_000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} h`;
  return `${hours} h ${mins} min`;
}

function formatTime(isoString: string): string {
  const d = new Date(isoString);
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function formatDate(isoString: string): string {
  const d = new Date(isoString);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

export default function SleepScreen() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SleepSession[]>([]);
  const [targetHours, setTargetHours] = useState(8);
  const [loading, setLoading] = useState(false);
  const [showTargetModal, setShowTargetModal] = useState(false);
  const [targetInput, setTargetInput] = useState("8");
  const [logSheetOpen, setLogSheetOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<SleepSession | null>(null);

  const loadData = useCallback(async () => {
    const [all, target] = await Promise.all([
      getAllSleep(),
      getSleepTargetHours(),
    ]);
    setSessions(all);
    setTargetHours(target);
    setTargetInput(String(target));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  // Active session
  const activeSession = sessions.find((s) => !s.endedAt);

  // Completed sessions sorted newest first
  const completed = sessions.filter((s) => Boolean(s.endedAt));

  // Last night's session (most recent completed)
  const lastSession = completed[0];
  const lastDurationMs = lastSession
    ? new Date(lastSession.endedAt!).getTime() -
      new Date(lastSession.startedAt).getTime()
    : null;

  // 7-day average calculation
  const today = getTodayKey();
  const past7DaysKeys = Array.from({ length: 7 }, (_, i) =>
    addDaysToKey(today, -6 + i),
  );

  const completedInLast7 = completed.filter((s) => {
    const k = dateKeyFromTimestamp(s.endedAt ?? s.startedAt);
    return k && past7DaysKeys.includes(k);
  });

  const avgLast7Ms =
    completedInLast7.length > 0
      ? completedInLast7.reduce((sum, s) => {
          return (
            sum +
            (new Date(s.endedAt!).getTime() -
              new Date(s.startedAt).getTime())
          );
        }, 0) / completedInLast7.length
      : null;

  // Sentence comparison
  let sentence = "No sleep logged yet.";
  if (lastDurationMs !== null && avgLast7Ms !== null) {
    const diffMs = lastDurationMs - avgLast7Ms;
    const diffMin = Math.round(Math.abs(diffMs) / 60_000);
    if (diffMin < 5) {
      sentence = "Right on your 7-day average.";
    } else if (diffMs > 0) {
      sentence = `${diffMin} min more than your average.`;
    } else {
      sentence = `${diffMin} min less than your average.`;
    }
  }

  // WeekBars data (7 days ending with today)
  const weekData: WeekDayBarData[] = past7DaysKeys.map((key) => {
    const dayDate = new Date(key + "T12:00:00");
    const dayLetter = WEEKDAY_LETTERS[dayDate.getDay()];
    const daySessions = completed.filter(
      (s) => dateKeyFromTimestamp(s.endedAt ?? s.startedAt) === key,
    );
    const dayDurationMs = daySessions.reduce(
      (acc, s) =>
        acc +
        (new Date(s.endedAt!).getTime() - new Date(s.startedAt).getTime()),
      0,
    );
    const dayHours = Math.round((dayDurationMs / 3_600_000) * 10) / 10;
    return {
      day: dayLetter,
      value: dayHours,
      isToday: key === today,
    };
  });

  // Bedtime variance: spread of start times (minutes from noon) for sessions in past 7 days
  let bedtimeVariedText: string | null = null;
  if (completedInLast7.length >= 3) {
    const minutesFromNoon = completedInLast7.map((s) => {
      const d = new Date(s.startedAt);
      const h = d.getHours();
      const m = d.getMinutes();
      // Normalize noon as 0, 23:00 as 11*60, 02:00 as 14*60
      const totalMins = (h >= 12 ? h - 12 : h + 12) * 60 + m;
      return totalMins;
    });
    const minM = Math.min(...minutesFromNoon);
    const maxM = Math.max(...minutesFromNoon);
    const spreadMins = maxM - minM;
    const spreadH = Math.floor(spreadMins / 60);
    const spreadRemM = spreadMins % 60;
    const spreadStr =
      spreadH > 0
        ? `${spreadH} h ${spreadRemM > 0 ? `${spreadRemM} min` : ""}`
        : `${spreadRemM} min`;
    bedtimeVariedText = `Bedtime varied by ${spreadStr.trim()} this week.`;
  }

  // Toggle going to sleep / awake. Kept as a secondary action: the
  // primary action is logging a night, which is what most opens need.
  const handleToggleSleep = async () => {
    setLoading(true);
    try {
      if (activeSession) {
        await endSleep(activeSession.id);
      } else {
        await startSleep();
      }
      await loadData();
    } catch {
      showToast("Couldn't update sleep");
    } finally {
      setLoading(false);
    }
  };

  const openLogSheet = () => {
    setEditingSession(null);
    setLogSheetOpen(true);
  };

  const openEditSheet = (session: SleepSession) => {
    setEditingSession(session);
    setLogSheetOpen(true);
  };

  // Delete session, with a real undo instead of a confirm dialog.
  const handleDeleteSession = async (session: SleepSession) => {
    try {
      await deleteSleepSession(session.id);
      await loadData();
      showUndoToast({
        message: "Sleep deleted",
        onUndo: async () => {
          await restoreSleepSession(session);
          await loadData();
        },
      });
    } catch {
      showToast("Couldn't delete sleep");
    }
  };

  // Target change
  const handleSaveTarget = async () => {
    const parsed = parseFloat(targetInput);
    if (!isNaN(parsed) && parsed > 0) {
      await setSleepTargetHours(parsed);
      setTargetHours(parsed);
    }
    setShowTargetModal(false);
  };

  // Entry list items
  const entryItems: EntryListItem[] = completed.map((s) => {
    const durationMs =
      new Date(s.endedAt!).getTime() - new Date(s.startedAt).getTime();
    const extra = [
      s.quality ? `quality ${s.quality}/5` : null,
      s.rested === true ? "rested" : s.rested === false ? "not rested" : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      id: s.id,
      title: `Night of ${formatDate(s.startedAt)}`,
      sub: `${formatTime(s.startedAt)} to ${formatTime(s.endedAt!)}${extra ? ` · ${extra}` : ""}`,
      value: formatDuration(durationMs),
      actions: (
        <View style={styles.rowActions}>
          <Pressable
            onPress={() => openEditSheet(s)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Edit session"
          >
            <Text style={styles.actionLink}>Edit</Text>
          </Pressable>
          <Pressable
            onPress={() => void handleDeleteSession(s)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Delete session"
          >
            <Text style={styles.actionLink}>Delete</Text>
          </Pressable>
        </View>
      ),
    };
  });

  return (
    <ModulePage
      title="Sleep"
      accentColor={Q.accent.orchid}
      onBack={() => router.back()}
      contextText={`Target ${targetHours}h`}
      onContextPress={() => setShowTargetModal(true)}
      hero={
        <HeroStat
          value={lastDurationMs ? formatDuration(lastDurationMs) : "--"}
          unit="last night"
          sentence={sentence}
        />
      }
      chart={
        <View style={styles.chartContainer}>
          <WeekBars
            data={weekData}
            target={targetHours}
            accent={Q.accent.orchid}
            height={110}
          />
          {bedtimeVariedText ? (
            <Text style={styles.chartFootnote}>{bedtimeVariedText}</Text>
          ) : null}
        </View>
      }
      primaryAction={{
        label: "Log last night",
        onPress: openLogSheet,
      }}
      secondaryActions={
        <Pressable
          onPress={handleToggleSleep}
          disabled={loading}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={
            activeSession ? "I'm awake" : "I'm going to sleep"
          }
          style={styles.toggleLink}
        >
          <Text style={styles.toggleLinkText}>
            {loading
              ? "Saving…"
              : activeSession
                ? "I'm awake"
                : "I'm going to sleep"}
          </Text>
        </Pressable>
      }
    >
      <View style={styles.entriesSection}>
        <Text style={styles.sectionTitle}>History</Text>
        <EntryList
          items={entryItems}
          emptyMessage="No sleep logged yet."
        />
      </View>

      <SleepSheet
        visible={logSheetOpen}
        onClose={() => setLogSheetOpen(false)}
        onSaved={() => void loadData()}
        initial={editingSession}
        defaultDateKey={addDaysToKey(getTodayKey(), -1)}
      />

      {/* Target Modal */}
      <Modal
        visible={showTargetModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowTargetModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowTargetModal(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Daily Sleep Target</Text>
            <View style={styles.targetInputRow}>
              <TextInput
                value={targetInput}
                onChangeText={setTargetInput}
                keyboardType="numeric"
                style={styles.targetInput}
                placeholder="8"
                placeholderTextColor={Q.color.mute}
              />
              <Text style={styles.targetUnit}>hours</Text>
            </View>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setShowTargetModal(false)}
                style={styles.modalCancel}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={handleSaveTarget} style={styles.modalSave}>
                <Text style={styles.modalSaveText}>Save</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  chartContainer: {
    paddingVertical: Q.space[2],
  },
  chartFootnote: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
    marginTop: Q.space[2],
  },
  entriesSection: {
    marginTop: Q.space[4],
  },
  sectionTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
    marginBottom: Q.space[2],
  },
  actionLink: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
  },
  rowActions: {
    flexDirection: "row",
    gap: Q.space[4],
  },
  toggleLink: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  toggleLinkText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.mute,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: Q.color.scrim,
    justifyContent: "center",
    alignItems: "center",
    padding: Q.space[4],
  },
  modalCard: {
    backgroundColor: Q.color.surface,
    borderWidth: 1,
    borderColor: Q.color.line,
    borderRadius: Q.radius.md,
    padding: Q.space[5],
    width: "100%",
    maxWidth: 320,
  },
  modalTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: Q.color.ink,
    marginBottom: Q.space[4],
  },
  targetInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Q.space[2],
    marginBottom: Q.space[5],
  },
  targetInput: {
    height: 48,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: Q.radius.sm,
    paddingHorizontal: Q.space[3],
    fontFamily: Q.font.displaySemiBold,
    fontSize: 20,
    color: Q.color.ink,
    width: 80,
    textAlign: "center",
  },
  targetUnit: {
    fontFamily: Q.font.sansRegular,
    fontSize: 15,
    color: Q.color.mute,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: Q.space[4],
  },
  modalCancel: {
    paddingVertical: Q.space[2],
    paddingHorizontal: Q.space[3],
  },
  modalCancelText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
  },
  modalSave: {
    backgroundColor: Q.color.ink,
    paddingVertical: Q.space[2],
    paddingHorizontal: Q.space[4],
    borderRadius: Q.radius.sm,
  },
  modalSaveText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.bg,
  },
});
