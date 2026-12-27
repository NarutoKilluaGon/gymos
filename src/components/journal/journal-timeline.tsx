import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GripVertical,
  Lock,
  Pin,
  Search,
  Share2,
  Trash2,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { DateNavigator } from "@/components/ds/date-navigator";
import { SkeletonList } from "@/components/ui/skeleton";
import { Q } from "@/constants/quiet";
import { getTimeline } from "@/services/timeline";
import {
  addJournalEntry,
  deleteJournalEntry,
  formatJournalMarkdown,
  reorderDayJournalEntries,
  togglePinJournalEntry,
  updateJournalEntry,
} from "@/storage/repositories/journal";
import type { JournalEntry } from "@/types/gymos";
import type { TimelineItem as TimelineItemType } from "@/types/timeline";
import { addDaysToKey, dateFromKey, getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

const MOODS: readonly { value: NonNullable<JournalEntry["mood"]>; label: string }[] = [
  { value: "rough", label: "Rough" },
  { value: "tired", label: "Tired" },
  { value: "okay", label: "Okay" },
  { value: "good", label: "Good" },
  { value: "great", label: "Great" },
];

const PROMPTS = [
  "What clicked today?",
  "Energy, sleep, or soreness notes...",
  "One win worth remembering...",
  "Anything slowing you down?",
] as const;

const WEEKDAY_SHORT = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function getDayKey(timestamp: string): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatClock24(timestamp: string): string {
  const d = new Date(timestamp);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatActivityLine(item: TimelineItemType): { label: string; detail?: string } {
  switch (item.kind) {
    case "workout":
      return {
        label: item.name || "Workout",
        detail: `${item.exerciseCount} exercises${item.durationMs ? ` · ${Math.round(item.durationMs / 60000)}m` : ""}`,
      };
    case "meal":
      return {
        label: item.name || "Meal",
        detail: [
          item.calories !== undefined ? `${Math.round(item.calories)} kcal` : "",
          item.protein !== undefined ? `${Math.round(item.protein)}g P` : "",
        ]
          .filter(Boolean)
          .join(" · ") || undefined,
      };
    case "water":
      return { label: "Water", detail: `${item.amountMl.toLocaleString()} ml` };
    case "weight":
      return { label: "Weight", detail: `${item.weight} ${item.unit}` };
    case "measurement":
      return { label: item.type, detail: `${item.value} ${item.unit}` };
    case "sleep":
      return { label: "Sleep ended" };
    case "northstar":
      return { label: "North Star", detail: item.title };
    case "routine":
      return { label: "Routine", detail: item.name };
    case "cardio":
      return {
        label: `Cardio · ${item.activity}`,
        detail: `${item.durationMin} min${item.calories ? ` · ${Math.round(item.calories)} kcal` : ""}`,
      };
    case "steps":
      return { label: "Steps", detail: item.count.toLocaleString() };
    case "phase":
      return {
        label: `${item.domain === "forge" ? "Training" : "Nutrition"} block ${item.action}`,
        detail: item.title,
      };
    case "readiness":
      return {
        label: `Energy · ${item.level.charAt(0).toUpperCase()}${item.level.slice(1)}`,
        detail: item.tag,
      };
    case "journal":
      return { label: item.text };
  }
}

type JournalTimelineProps = {
  onClose: () => void;
};

export function JournalTimeline({ onClose }: JournalTimelineProps) {
  const todayKey = getTodayKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [items, setItems] = useState<TimelineItemType[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<"all" | "notes">("all");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calMonth, setCalMonth] = useState(() => {
    const d = dateFromKey(todayKey);
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  // Inline Notes-app composer placed directly BELOW the last activity
  const [draft, setDraft] = useState("");
  const [draftMood, setDraftMood] = useState<JournalEntry["mood"]>(undefined);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  // Cross-day diary search
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const scrollRef = useRef<ScrollView>(null);
  const composerRef = useRef<TextInput>(null);

  const loadTimeline = useCallback(async () => {
    try {
      const data = await getTimeline();
      setItems(data);
    } catch {
      showToast("Couldn't load journal");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  // Days that have activity or notes (for calendar dots)
  const dayStats = useMemo(() => {
    const map = new Map<string, { activity: number; notes: number }>();
    for (const item of items) {
      const k = getDayKey(item.timestamp);
      const cur = map.get(k) ?? { activity: 0, notes: 0 };
      if (item.kind === "journal") cur.notes += 1;
      else cur.activity += 1;
      map.set(k, cur);
    }
    return map;
  }, [items]);

  // Chronological oldest -> newest for activity; personal notes honour manual order when set
  const dayItems = useMemo(() => {
    return items
      .filter((item) => getDayKey(item.timestamp) === selectedDate)
      .filter((item) => (filterMode === "notes" ? item.kind === "journal" : true))
      .sort((a, b) => {
        if (a.kind === "journal" && b.kind === "journal") {
          const oa = a.order;
          const ob = b.order;
          if (oa !== undefined && ob !== undefined && oa !== ob) return oa - ob;
        }
        return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      });
  }, [items, selectedDate, filterMode]);

  const dayNotes = useMemo(
    () => dayItems.filter((i): i is Extract<TimelineItemType, { kind: "journal" }> => i.kind === "journal"),
    [dayItems],
  );

  const handleTogglePin = async (id: string) => {
    try {
      const pinned = await togglePinJournalEntry(id);
      await loadTimeline();
      showToast(pinned ? "Pinned to Compass" : "Unpinned");
    } catch {
      showToast("Couldn't update pin");
    }
  };

  const handleMoveNote = async (noteId: string, dir: -1 | 1) => {
    const idx = dayNotes.findIndex((n) => n.id === noteId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= dayNotes.length) return;
    const ids = dayNotes.map((n) => n.id);
    const temp = ids[idx]!;
    ids[idx] = ids[swapIdx]!;
    ids[swapIdx] = temp;
    try {
      await reorderDayJournalEntries(selectedDate, ids);
      await loadTimeline();
    } catch {
      showToast("Couldn't reorder notes");
    }
  };

  const handleShareDay = async () => {
    const md = formatJournalMarkdown(
      `GymOS Journal · ${selectedDate}`,
      dayNotes.map((n) => ({
        id: n.id,
        text: n.text,
        mood: n.mood,
        timestamp: n.timestamp,
        pinned: n.pinned,
      })),
    );
    try {
      await Share.share({ message: md, title: `Journal · ${selectedDate}` });
    } catch {
      // Cancelled
    }
  };

  const activityCount = useMemo(
    () => dayItems.filter((i) => i.kind !== "journal").length,
    [dayItems],
  );
  const noteCount = useMemo(
    () => dayItems.filter((i) => i.kind === "journal").length,
    [dayItems],
  );

  // Cross-day search matches
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return items
      .filter((item) => {
        if (item.kind === "journal") return item.text.toLowerCase().includes(q);
        const line = formatActivityLine(item);
        return `${line.label} ${line.detail ?? ""}`.toLowerCase().includes(q);
      })
      .slice(0, 40);
  }, [items, searchQuery]);

  const promptHint = PROMPTS[Number(selectedDate.slice(-2)) % PROMPTS.length]!;

  const stepDay = (delta: number) => {
    const next = addDaysToKey(selectedDate, delta);
    if (next > todayKey) return;
    setSelectedDate(next);
  };

  const handleSaveInlineNote = async () => {
    const trimmed = draft.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await addJournalEntry(trimmed, draftMood, selectedDate);
      setDraft("");
      setDraftMood(undefined);
      await loadTimeline();
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 60);
    } catch {
      showToast("Couldn't save note");
    } finally {
      setSaving(false);
    }
  };

  const handleCommitEdit = async (id: string) => {
    const trimmed = editText.trim();
    setEditingId(null);
    if (!trimmed) return;
    try {
      await updateJournalEntry(id, trimmed);
      await loadTimeline();
      showToast("Note updated");
    } catch {
      showToast("Couldn't update note");
    }
  };

  const handleDeleteNote = (id: string) => {
    const doDelete = () => {
      void deleteJournalEntry(id)
        .then(loadTimeline)
        .catch(() => showToast("Couldn't delete note"));
    };
    if (Platform.OS === "web") {
      doDelete();
      showToast("Note removed");
      return;
    }
    Alert.alert("Delete this note?", "Only personal notes can be removed.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: doDelete },
    ]);
  };

  // Build month grid for calendar modal
  const calendarCells = useMemo(() => {
    const firstDay = new Date(calMonth.year, calMonth.month, 1);
    const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
    const leadingBlanks = (firstDay.getDay() + 6) % 7; // Mon = 0
    const cells: (string | null)[] = Array(leadingBlanks).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const mStr = String(calMonth.month + 1).padStart(2, "0");
      const dStr = String(d).padStart(2, "0");
      cells.push(`${calMonth.year}-${mStr}-${dStr}`);
    }
    return cells;
  }, [calMonth]);

  const nowClock = `${String(new Date().getHours()).padStart(2, "0")}:${String(
    new Date().getMinutes(),
  ).padStart(2, "0")}`;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Top header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={onClose}
            hitSlop={10}
            style={styles.iconBtn}
          >
            <ChevronLeft size={20} color={Q.color.ink} />
          </Pressable>
          <View>
            <Text style={styles.title}>Journal</Text>
            <Text style={styles.subtitle}>
              {`${activityCount} logged · ${noteCount} note${noteCount === 1 ? "" : "s"}`}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {dayNotes.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share day journal as Markdown"
              hitSlop={10}
              onPress={() => void handleShareDay()}
              style={styles.iconBtn}
            >
              <Share2 size={17} color={Q.color.mute} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? "Close search" : "Search journal"}
            hitSlop={10}
            onPress={() => {
              setSearchOpen((prev) => !prev);
              setSearchQuery("");
            }}
            style={styles.iconBtn}
          >
            {searchOpen ? (
              <X size={18} color={Q.color.ink} />
            ) : (
              <Search size={18} color={Q.color.mute} />
            )}
          </Pressable>
        </View>
      </View>

      {/* DateNavigator — identical feel to Forge & Nourish */}
      {!searchOpen ? (
        <View style={styles.navWrap}>
          <DateNavigator
            dateKey={selectedDate}
            todayKey={todayKey}
            onStep={stepDay}
            onOpenCalendar={() => {
              const d = dateFromKey(selectedDate);
              setCalMonth({ year: d.getFullYear(), month: d.getMonth() });
              setCalendarOpen(true);
            }}
            onBackToToday={() => setSelectedDate(todayKey)}
            accentColor={Q.accent.brass}
          />
          <View style={styles.filterRow}>
            {(["all", "notes"] as const).map((mode) => {
              const active = filterMode === mode;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setFilterMode(mode)}
                  style={[styles.filterTab, active && styles.filterTabActive]}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {mode === "all" ? "All day" : "Notes only"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        <View style={styles.searchWrap}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search notes & activity across all days..."
            placeholderTextColor={Q.color.mute}
            style={styles.searchInput}
            autoFocus
            autoCorrect={false}
          />
        </View>
      )}

      {/* Main page body */}
      {loading ? (
        <View style={styles.loadingWrap}>
          <SkeletonList count={5} height={48} />
        </View>
      ) : searchOpen ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {searchQuery.trim() === "" ? (
            <Text style={styles.emptyHint}>Type a keyword to search your whole journal.</Text>
          ) : searchResults.length === 0 ? (
            <Text style={styles.emptyHint}>No matching entries.</Text>
          ) : (
            searchResults.map((item) => {
              const day = getDayKey(item.timestamp);
              const line = formatActivityLine(item);
              return (
                <Pressable
                  key={`${item.kind}-${item.id}`}
                  style={styles.searchResultRow}
                  onPress={() => {
                    setSelectedDate(day);
                    setSearchOpen(false);
                    setSearchQuery("");
                  }}
                >
                  <Text style={styles.searchDate}>{`${day} · ${formatClock24(item.timestamp)}`}</Text>
                  <Text style={styles.searchResultText} numberOfLines={2}>
                    {item.kind === "journal" ? item.text : `${line.label}${line.detail ? ` · ${line.detail}` : ""}`}
                  </Text>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {dayItems.length === 0 ? (
            <View style={styles.emptyDay}>
              <Text style={styles.emptyHint}>
                {filterMode === "notes"
                  ? "No notes written on this day yet."
                  : "Nothing logged on this day yet."}
              </Text>
            </View>
          ) : (
            <View style={styles.pageLines}>
              {dayItems.map((item) => {
                const time = formatClock24(item.timestamp);

                if (item.kind !== "journal") {
                  // Read-only timestamped system activity line (cannot be deleted here)
                  const line = formatActivityLine(item);
                  return (
                    <View
                      key={`${item.kind}-${item.id}`}
                      style={styles.activityLine}
                      accessibilityLabel={`${time} ${line.label} (read-only)`}
                    >
                      <Text style={styles.timeCol}>{time}</Text>
                      <View style={styles.activityDot} />
                      <View style={styles.activityBody}>
                        <Text style={styles.activityTitle}>{line.label}</Text>
                        {line.detail ? (
                          <Text style={styles.activityDetail}>{line.detail}</Text>
                        ) : null}
                      </View>
                      <Lock size={12} color={Q.color.mute} />
                    </View>
                  );
                }

                // Editable, reorderable, pinnable personal diary note block
                const isEditing = editingId === item.id;
                const noteIdx = dayNotes.findIndex((n) => n.id === item.id);
                return (
                  <View key={`journal-${item.id}`} style={styles.noteBlock}>
                    <View style={styles.noteHeader}>
                      <GripVertical size={13} color={Q.color.mute} />
                      <Text style={styles.timeCol}>{time}</Text>
                      {item.mood ? (
                        <Text style={styles.moodTag}>
                          {item.mood.charAt(0).toUpperCase() + item.mood.slice(1)}
                        </Text>
                      ) : null}
                      {item.pinned ? (
                        <Text style={styles.moodTag}>Pinned</Text>
                      ) : null}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: "auto" }}>
                        {noteIdx > 0 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Move note up"
                            hitSlop={6}
                            onPress={() => void handleMoveNote(item.id, -1)}
                          >
                            <ChevronUp size={14} color={Q.color.mute} />
                          </Pressable>
                        ) : null}
                        {noteIdx >= 0 && noteIdx < dayNotes.length - 1 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Move note down"
                            hitSlop={6}
                            onPress={() => void handleMoveNote(item.id, 1)}
                          >
                            <ChevronDown size={14} color={Q.color.mute} />
                          </Pressable>
                        ) : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={item.pinned ? "Unpin note" : "Pin note to Compass"}
                          hitSlop={6}
                          onPress={() => void handleTogglePin(item.id)}
                        >
                          <Pin size={13} color={item.pinned ? Q.accent.brass : Q.color.mute} />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Delete note"
                          hitSlop={6}
                          onPress={() => handleDeleteNote(item.id)}
                        >
                          <Trash2 size={13} color={Q.color.mute} />
                        </Pressable>
                      </View>
                    </View>

                    {isEditing ? (
                      <View style={styles.editWrap}>
                        <TextInput
                          value={editText}
                          onChangeText={setEditText}
                          multiline
                          autoFocus
                          style={styles.editInput}
                          onBlur={() => void handleCommitEdit(item.id)}
                        />
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void handleCommitEdit(item.id)}
                          style={styles.inlineSaveBtn}
                        >
                          <Text style={styles.inlineSaveText}>Done</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityHint="Tap to edit note"
                        onPress={() => {
                          setEditingId(item.id);
                          setEditText(item.text);
                        }}
                      >
                        <Text style={styles.noteText}>{item.text}</Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {/* Live Notes-app cursor area directly BELOW the last activity */}
          <Pressable
            onPress={() => composerRef.current?.focus()}
            style={styles.composerArea}
            accessibilityLabel="Write a journal note"
          >
            <View style={styles.composerTop}>
              <Text style={styles.timeCol}>
                {selectedDate === todayKey ? nowClock : "Note"}
              </Text>
              <Text style={styles.composerHint}>
                {dayItems.length > 0 ? "Continue this day..." : promptHint}
              </Text>
            </View>

            <TextInput
              ref={composerRef}
              value={draft}
              onChangeText={setDraft}
              placeholder={promptHint}
              placeholderTextColor={Q.color.mute}
              multiline
              style={styles.composerInput}
              textAlignVertical="top"
              accessibilityLabel="Journal note input"
            />

            {draft.length === 0 && noteCount === 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setDraft(`${promptHint} `);
                  composerRef.current?.focus();
                }}
                style={styles.promptChip}
              >
                <Text style={styles.promptChipText}>{`Try: "${promptHint}"`}</Text>
              </Pressable>
            ) : null}

            <View style={styles.composerFooter}>
              <View style={styles.moodRow}>
                {MOODS.map((m) => {
                  const active = draftMood === m.value;
                  return (
                    <Pressable
                      key={m.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() =>
                        setDraftMood((prev) => (prev === m.value ? undefined : m.value))
                      }
                      style={[styles.moodChip, active && styles.moodChipActive]}
                    >
                      <Text style={[styles.moodChipText, active && styles.moodChipTextActive]}>
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {draft.trim().length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Save journal note"
                  disabled={saving}
                  onPress={() => void handleSaveInlineNote()}
                  style={styles.saveBtn}
                >
                  <Text style={styles.saveBtnText}>Save</Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>

          <Text style={styles.readOnlyFootnote}>
            Activity lines with a lock icon come automatically from your logs and can&apos;t be removed here.
          </Text>
        </ScrollView>
      )}

      {/* Calendar Picker Modal */}
      <Modal
        visible={calendarOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCalendarOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setCalendarOpen(false)} />
          <View style={styles.calCard}>
            <View style={styles.calHeader}>
              <Pressable
                hitSlop={10}
                onPress={() =>
                  setCalMonth((prev) =>
                    prev.month === 0
                      ? { year: prev.year - 1, month: 11 }
                      : { year: prev.year, month: prev.month - 1 },
                  )
                }
              >
                <ChevronLeft size={20} color={Q.color.ink} />
              </Pressable>
              <Text style={styles.calMonthTitle}>
                {`${MONTHS_LONG[calMonth.month]} ${calMonth.year}`}
              </Text>
              <Pressable
                hitSlop={10}
                onPress={() =>
                  setCalMonth((prev) =>
                    prev.month === 11
                      ? { year: prev.year + 1, month: 0 }
                      : { year: prev.year, month: prev.month + 1 },
                  )
                }
              >
                <ChevronRight size={20} color={Q.color.ink} />
              </Pressable>
            </View>

            <View style={styles.calWeekRow}>
              {WEEKDAY_SHORT.map((d, i) => (
                <Text key={i} style={styles.calWeekLabel}>
                  {d}
                </Text>
              ))}
            </View>

            <View style={styles.calGrid}>
              {calendarCells.map((key, idx) => {
                if (!key) return <View key={`b-${idx}`} style={styles.calCell} />;
                const isFuture = key > todayKey;
                const isSelected = key === selectedDate;
                const stats = dayStats.get(key);
                const hasNote = Boolean(stats && stats.notes > 0);
                const hasAct = Boolean(stats && stats.activity > 0);

                return (
                  <Pressable
                    key={key}
                    disabled={isFuture}
                    onPress={() => {
                      setSelectedDate(key);
                      setCalendarOpen(false);
                    }}
                    style={[
                      styles.calCell,
                      isSelected && styles.calCellSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.calDayNum,
                        isFuture && styles.calDayFuture,
                        isSelected && styles.calDaySelected,
                      ]}
                    >
                      {Number(key.slice(-2))}
                    </Text>
                    <View style={styles.calDotRow}>
                      {hasNote ? <View style={styles.dotNote} /> : null}
                      {hasAct ? <View style={styles.dotAct} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.calLegend}>
              Gold dot = note written · Soft dot = activity logged
            </Text>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 20,
    color: Q.color.ink,
  },
  subtitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  navWrap: {
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  filterRow: {
    flexDirection: "row",
    gap: 18,
    marginTop: 6,
  },
  filterTab: {
    paddingBottom: 10,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  filterTabActive: {
    borderBottomColor: Q.accent.brass,
  },
  filterText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
  },
  filterTextActive: {
    color: Q.color.ink,
  },
  searchWrap: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  searchInput: {
    height: 44,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 12,
    paddingHorizontal: 14,
    color: Q.color.ink,
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
  },
  loadingWrap: {
    padding: 20,
  },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 96,
  },
  emptyDay: {
    paddingVertical: 14,
  },
  emptyHint: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
  },
  pageLines: {
    gap: 14,
  },
  activityLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  timeCol: {
    width: 44,
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.mute,
    fontVariant: ["tabular-nums"],
  },
  activityDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: Q.color.mute,
  },
  activityBody: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: 6,
  },
  activityTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
  },
  activityDetail: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  noteBlock: {
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: Q.accent.brass,
    paddingVertical: 4,
    gap: 4,
  },
  noteHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  moodTag: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.accent.brass,
  },
  noteDeleteBtn: {
    marginLeft: "auto",
    padding: 4,
  },
  noteText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 15,
    color: Q.color.ink,
    lineHeight: 22,
  },
  editWrap: { gap: 8 },
  editInput: {
    fontFamily: Q.font.sansRegular,
    fontSize: 15,
    color: Q.color.ink,
    lineHeight: 22,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 10,
    padding: 10,
    minHeight: 68,
  },
  inlineSaveBtn: {
    alignSelf: "flex-end",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Q.color.ink,
  },
  inlineSaveText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.bg,
  },
  composerArea: {
    marginTop: 22,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    minHeight: 220,
    gap: 8,
  },
  composerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  composerHint: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  composerInput: {
    fontFamily: Q.font.sansRegular,
    fontSize: 16,
    color: Q.color.ink,
    lineHeight: 24,
    minHeight: 110,
    paddingVertical: 4,
  },
  promptChip: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  promptChipText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  composerFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 6,
  },
  moodRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  moodChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  moodChipActive: {
    borderColor: Q.accent.brass,
  },
  moodChipText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.mute,
  },
  moodChipTextActive: {
    color: Q.color.ink,
  },
  saveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: Q.color.ink,
  },
  saveBtnText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.bg,
  },
  readOnlyFootnote: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 20,
    lineHeight: 17,
  },
  searchResultRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    gap: 4,
  },
  searchDate: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.accent.brass,
  },
  searchResultText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.ink,
    lineHeight: 20,
  },
  modal: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },
  calCard: {
    backgroundColor: Q.color.surface,
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  calHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  calMonthTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 16,
    color: Q.color.ink,
  },
  calWeekRow: {
    flexDirection: "row",
  },
  calWeekLabel: {
    flex: 1,
    textAlign: "center",
    fontFamily: Q.font.sansMedium,
    fontSize: 11,
    color: Q.color.mute,
  },
  calGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  calCell: {
    width: "14.28%",
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  calCellSelected: {
    borderWidth: 1,
    borderColor: Q.accent.brass,
  },
  calDayNum: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.ink,
  },
  calDayFuture: {
    color: Q.color.mute,
  },
  calDaySelected: {
    color: Q.accent.brass,
  },
  calDotRow: {
    flexDirection: "row",
    gap: 3,
    height: 5,
    marginTop: 2,
  },
  dotNote: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Q.accent.brass,
  },
  dotAct: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Q.color.mute,
  },
  calLegend: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
    textAlign: "center",
  },
});
