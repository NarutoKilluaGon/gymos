import React, { useCallback, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Check } from "lucide-react-native";
import { Q } from "@/constants/quiet";
import { ModulePage } from "@/components/ds/module-page";
import { HeroStat } from "@/components/ds/hero-stat";
import {
  addSupplement,
  archiveSupplement,
  getSupplements,
  type Supplement,
  type SupplementTiming,
  updateSupplement,
} from "@/storage/repositories/supplements";
import {
  computeSupplementAdherence,
  doseStateOf,
  getAllSupplementLogs,
  getSupplementLogsForDate,
  setSupplementDose,
  type SupplementDayLogs,
  type SupplementDoseState,
} from "@/storage/repositories/supplement-logs";
import { addDaysToKey, getTodayKey } from "@/utils/date";
import { useTodayKey } from "@/hooks/use-today-key";
import { showToast } from "@/utils/toast";

const TIMING_OPTIONS: { id: SupplementTiming; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "with-food", label: "With food" },
  { id: "pre-workout", label: "Pre-workout" },
  { id: "evening", label: "Evening" },
];

function formatSinceDate(isoOrKey: string): string {
  const d = new Date(isoOrKey.includes("T") ? isoOrKey : isoOrKey + "T12:00:00");
  if (isNaN(d.getTime())) return isoOrKey;
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

export default function SupplementsScreen() {
  const router = useRouter();
  const [supplements, setSupplements] = useState<Supplement[]>([]);
  const [todayLogs, setTodayLogs] = useState<SupplementDayLogs>({});
  const [allLogs, setAllLogs] = useState<Record<string, SupplementDayLogs>>({});
  const [selectedSupp, setSelectedSupp] = useState<Supplement | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // Add modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [addName, setAddName] = useState("");
  const [addDose, setAddDose] = useState("");
  const [addTiming, setAddTiming] = useState<SupplementTiming>("morning");

  // Edit/Detail modal state
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDose, setEditDose] = useState("");
  const [editTiming, setEditTiming] = useState<SupplementTiming>("morning");
  const [editPurpose, setEditPurpose] = useState("");

  const loadData = useCallback(async () => {
    const day = getTodayKey();

    try {
      const [all, logs, hist] = await Promise.all([
        getSupplements(),
        getSupplementLogsForDate(day),
        getAllSupplementLogs(),
      ]);
      setSupplements(all);
      setTodayLogs(logs);
      setAllLogs(hist);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  // `today` is read at render time, so while the app is open past
  // midnight the stack and the dose ticks land in the wrong day and
  // then the reloaded values drop the tick (the audit B7).
  const today = useTodayKey();
  const enabledSupps = supplements.filter((s) => s.enabled && !s.stoppedOn);
  const takenCount = enabledSupps.filter(
    (s) => doseStateOf(todayLogs[s.id]) === "taken",
  ).length;
  const skippedCount = enabledSupps.filter(
    (s) => doseStateOf(todayLogs[s.id]) === "skipped",
  ).length;
  const totalCount = enabledSupps.length;

  const handleSetDose = async (
    suppId: string,
    nextState: SupplementDoseState,
  ) => {
    const previous = todayLogs[suppId];

    setTodayLogs((prev) => {
      const next = { ...prev };

      if (nextState === "not-yet") {
        delete next[suppId];
      } else {
        next[suppId] = nextState;
      }

      return next;
    });

    try {
      await setSupplementDose(today, suppId, nextState);
      await loadData();
    } catch {
      // Revert the optimistic answer so the screen never claims a dose that
      // was not stored.
      setTodayLogs((prev) => {
        const next = { ...prev };

        if (previous === undefined) {
          delete next[suppId];
        } else {
          next[suppId] = previous;
        }

        return next;
      });
      showToast("Couldn't save that dose");
    }
  };

  /** Tapping the state that is already set clears it back to Not yet. */
  const handleTapDose = (suppId: string, state: SupplementDoseState) => {
    const current = doseStateOf(todayLogs[suppId]);

    void handleSetDose(
      suppId,
      current === state ? "not-yet" : state,
    );
  };

  const handleAddSupplement = async () => {
    const value = addName.trim();
    if (!value) return;

    try {
      const result = await addSupplement(value, {
        dosage: addDose.trim() || undefined,
        timing: addTiming,
      });

      if (!result.ok) {
        // Keep the modal open and the typed name in place so the next tap
        // is a correction, not a re-entry.
        showToast(
          result.reason === "duplicate"
            ? `${value} is already in your stack`
            : "Give the supplement a name",
        );
        return;
      }

      if (result.resumed) {
        showToast(`${result.supplement.name} resumed`, "success");
      }

      setAddName("");
      setAddDose("");
      setAddTiming("morning");
      setShowAddModal(false);
      await loadData();
    } catch {
      showToast("Couldn't save supplement");
    }
  };

  const handleOpenDetail = (supp: Supplement) => {
    setSelectedSupp(supp);
    setEditName(supp.name);
    setEditDose(supp.dosage ?? "");
    setEditTiming(supp.timing ?? "morning");
    setEditPurpose(supp.purpose ?? "");
    setShowDetailModal(true);
  };

  const handleSaveDetail = async () => {
    if (!selectedSupp) return;

    try {
      await updateSupplement({
        ...selectedSupp,
        name: editName.trim() || selectedSupp.name,
        dosage: editDose.trim() || undefined,
        timing: editTiming,
        purpose: editPurpose.trim() || undefined,
      });
    } catch {
      showToast("Couldn't save changes");
      return;
    }

    setShowDetailModal(false);
    setSelectedSupp(null);
    await loadData();
  };

  const handleToggleStop = async () => {
    if (!selectedSupp) return;
    const isStopped = Boolean(selectedSupp.stoppedOn);

    try {
      await updateSupplement({
        ...selectedSupp,
        stoppedOn: isStopped ? undefined : today,
      });
    } catch {
      showToast(isStopped ? "Couldn't restart it" : "Couldn't stop it");
      return;
    }

    setShowDetailModal(false);
    setSelectedSupp(null);
    await loadData();
  };

  const handleArchive = async () => {
    if (!selectedSupp) return;
    const target = selectedSupp;
    Alert.alert(
      "Archive supplement?",
      `Are you sure you want to archive ${target.name}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Archive",
          style: "destructive",
          onPress: async () => {
            try {
              await archiveSupplement(target.id);
            } catch {
              showToast("Couldn't archive it");
              return;
            }

            setShowDetailModal(false);
            setSelectedSupp(null);
            await loadData();
          },
        },
      ],
    );
  };

  // Past 30 days keys for the adherence bar (oldest to newest)
  const past30DaysKeys = Array.from({ length: 30 }, (_, i) =>
    addDaysToKey(today, -29 + i),
  );
  const historyKeys = Array.from({ length: 14 }, (_, i) =>
    addDaysToKey(today, -13 + i),
  );
  const selectedAdherence = selectedSupp
    ? computeSupplementAdherence(selectedSupp, allLogs, today)
    : null;

  const remainingCount = Math.max(
    0,
    totalCount - takenCount - skippedCount,
  );
  const heroSentence =
    totalCount === 0
      ? "No supplements configured."
      : takenCount === totalCount
        ? "All supplements taken."
        : skippedCount > 0
          ? `${takenCount} taken · ${skippedCount} skipped · ${remainingCount} not yet`
          : `${remainingCount} remaining today.`;

  return (
    <ModulePage
      title="Supplements"
      accentColor={Q.accent.brass}
      onBack={() => router.back()}
      contextText="+ Add"
      onContextPress={() => setShowAddModal(true)}
      hero={
        <HeroStat
          value={`${takenCount} / ${totalCount}`}
          unit="taken today"
          sentence={heroSentence}
        />
      }
    >
      {/* 1. Today Checklist */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Today</Text>
      </View>
      <View style={styles.listCard}>
        {loading && supplements.length === 0 ? (
          <Text style={styles.emptyNotice}>Loading…</Text>
        ) : loadError ? (
          <Pressable
            onPress={() => void loadData()}
            accessibilityRole="button"
            accessibilityLabel="Retry loading supplements"
            style={styles.retryRow}
          >
            <Text style={styles.emptyNotice}>
              {"Couldn't load your stack. Tap to retry."}
            </Text>
          </Pressable>
        ) : enabledSupps.length === 0 ? (
          <Text style={styles.emptyNotice}>No active supplements.</Text>
        ) : (
          enabledSupps.map((supp, index) => {
            const state = doseStateOf(todayLogs[supp.id]);
            const isTaken = state === "taken";
            const isSkipped = state === "skipped";
            const isLast = index === enabledSupps.length - 1;

            return (
              <View key={supp.id}>
                <View style={styles.todayRow}>
                  <Pressable
                    onPress={() => handleTapDose(supp.id, "taken")}
                    style={styles.todayRowLeft}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isTaken }}
                    accessibilityLabel={`${supp.name} ${
                      isTaken ? "taken" : isSkipped ? "skipped" : "not yet"
                    }`}
                  >
                    <View
                      style={[
                        styles.circleCheck,
                        isTaken && styles.circleCheckFilled,
                        isSkipped && styles.circleCheckSkipped,
                      ]}
                    >
                      {isTaken ? (
                        <Check size={14} color={Q.color.bg} strokeWidth={3} />
                      ) : isSkipped ? (
                        <View style={styles.circleDash} />
                      ) : null}
                    </View>
                    <View style={styles.todayNameCol}>
                      <Text style={styles.suppName}>{supp.name}</Text>
                      <Text style={styles.suppSub}>
                        {[
                          supp.dosage,
                          supp.timing ? supp.timing.replace("-", " ") : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.stateRow}>
                    <Pressable
                      onPress={() => handleTapDose(supp.id, "taken")}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${supp.name} taken`}
                      accessibilityState={{ selected: isTaken }}
                      style={[
                        styles.statePill,
                        isTaken && styles.statePillSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statePillText,
                          isTaken && styles.statePillTextSelected,
                        ]}
                      >
                        Taken
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => handleTapDose(supp.id, "skipped")}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${supp.name} skipped`}
                      accessibilityState={{ selected: isSkipped }}
                      style={[
                        styles.statePill,
                        isSkipped && styles.statePillSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statePillText,
                          isSkipped && styles.statePillTextSelected,
                        ]}
                      >
                        Skip
                      </Text>
                    </Pressable>
                  </View>
                </View>
                {!isLast ? <View style={styles.hairline} /> : null}
              </View>
            );
          })
        )}
      </View>

      {/* 2. Stack Section */}
      <View style={[styles.sectionHeader, { marginTop: Q.space[6] }]}>
        <Text style={styles.sectionTitle}>Stack</Text>
      </View>
      <View style={styles.listCard}>
        {supplements.length === 0 ? (
          <Text style={styles.emptyNotice}>No supplements in your stack.</Text>
        ) : (
          supplements.map((supp, index) => {
            const isLast = index === supplements.length - 1;
            const isStopped = Boolean(supp.stoppedOn);
            const adherence = computeSupplementAdherence(supp, allLogs, today);

            return (
              <View key={`stack-${supp.id}`}>
                <Pressable
                  onPress={() => handleOpenDetail(supp)}
                  style={styles.stackRow}
                  accessibilityRole="button"
                >
                  <View style={styles.stackInfoRow}>
                    <View style={styles.stackTitleCol}>
                      <View style={styles.nameWithBadge}>
                        <Text
                          style={[
                            styles.stackName,
                            isStopped && styles.stoppedText,
                          ]}
                        >
                          {supp.name}
                        </Text>
                        {isStopped ? (
                          <Text style={styles.stoppedBadge}>Stopped</Text>
                        ) : null}
                      </View>
                      <Text style={styles.stackSub}>
                        {[
                          supp.dosage,
                          supp.timing ? supp.timing.replace("-", " ") : null,
                          supp.startedOn ? `Since ${formatSinceDate(supp.startedOn)}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </View>
                  </View>

                  {/* 30-day adherence: one bar, three day states */}
                  <View style={styles.adherenceRow}>
                    <View style={styles.adherenceTrack}>
                      {past30DaysKeys.map((k) => {
                        const dayState = doseStateOf(allLogs[k]?.[supp.id]);

                        return (
                          <View
                            key={k}
                            style={[
                              styles.adherenceSeg,
                              {
                                backgroundColor:
                                  dayState === "taken"
                                    ? Q.accent.brass
                                    : dayState === "skipped"
                                      ? Q.color.lineStrong
                                      : Q.color.line,
                              },
                            ]}
                          />
                        );
                      })}
                    </View>
                    <Text style={styles.adherenceText}>
                      {adherence.percent === null
                        ? "—"
                        : `${adherence.percent}%`}{" "}
                      · {adherence.taken}/{adherence.eligibleDays} d
                    </Text>
                  </View>
                </Pressable>
                {!isLast ? <View style={styles.hairline} /> : null}
              </View>
            );
          })
        )}
      </View>

      {/* Add Modal */}
      <Modal
        visible={showAddModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAddModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowAddModal(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Add Supplement</Text>
            <TextInput
              value={addName}
              onChangeText={setAddName}
              placeholder="Name (e.g. Creatine)"
              placeholderTextColor={Q.color.mute}
              style={styles.inputField}
            />
            <TextInput
              value={addDose}
              onChangeText={setAddDose}
              placeholder="Dose (e.g. 5g, optional)"
              placeholderTextColor={Q.color.mute}
              style={[styles.inputField, { marginTop: Q.space[3] }]}
            />

            {/* Timing Text Tabs */}
            <Text style={[styles.fieldLabel, { marginTop: Q.space[3] }]}>Timing</Text>
            <View style={styles.timingTabsRow}>
              {TIMING_OPTIONS.map((opt) => {
                const isSelected = addTiming === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setAddTiming(opt.id)}
                    style={[
                      styles.timingTab,
                      isSelected && styles.timingTabSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.timingTabText,
                        isSelected && styles.timingTabTextSelected,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={handleAddSupplement}
              style={styles.primaryInkButton}
              accessibilityRole="button"
            >
              <Text style={styles.primaryInkButtonText}>Add</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Detail / Edit Modal */}
      <Modal
        visible={showDetailModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDetailModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowDetailModal(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Edit Supplement</Text>
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder="Name"
                placeholderTextColor={Q.color.mute}
                style={styles.inputField}
              />
              <TextInput
                value={editDose}
                onChangeText={setEditDose}
                placeholder="Dose"
                placeholderTextColor={Q.color.mute}
                style={[styles.inputField, { marginTop: Q.space[3] }]}
              />
              <TextInput
                value={editPurpose}
                onChangeText={setEditPurpose}
                placeholder="Purpose (optional)"
                placeholderTextColor={Q.color.mute}
                style={[styles.inputField, { marginTop: Q.space[3] }]}
              />

              {/* Per-supplement history */}
              {selectedSupp && selectedAdherence ? (
                <>
                  <Text style={[styles.fieldLabel, { marginTop: Q.space[4] }]}>
                    Last 14 days
                  </Text>
                  <View style={styles.historyRow}>
                    {historyKeys.map((key) => {
                      const dayState = doseStateOf(
                        allLogs[key]?.[selectedSupp.id],
                      );

                      return (
                        <View
                          key={key}
                          style={[
                            styles.historyCell,
                            dayState === "taken" && styles.historyTaken,
                            dayState === "skipped" && styles.historySkipped,
                          ]}
                        />
                      );
                    })}
                  </View>
                  <Text style={styles.adherenceText}>
                    Taken {selectedAdherence.taken} of{" "}
                    {selectedAdherence.eligibleDays} days
                    {selectedAdherence.percent === null
                      ? ""
                      : ` · ${selectedAdherence.percent}%`}
                  </Text>
                </>
              ) : null}

              {/* Timing */}
              <Text style={[styles.fieldLabel, { marginTop: Q.space[4] }]}>
                Timing
              </Text>
              <View style={styles.timingTabsRow}>
                {TIMING_OPTIONS.map((opt) => {
                  const isSelected = editTiming === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setEditTiming(opt.id)}
                      style={[
                        styles.timingTab,
                        isSelected && styles.timingTabSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.timingTabText,
                          isSelected && styles.timingTabTextSelected,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Action Buttons */}
              <View style={styles.detailActionsRow}>
                <Pressable
                  onPress={handleToggleStop}
                  style={styles.textActionButton}
                >
                  <Text style={styles.textActionLabel}>
                    {selectedSupp?.stoppedOn ? "Resume" : "Stop"}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleArchive}
                  style={styles.textActionButton}
                >
                  <Text style={styles.textActionLabel}>Archive</Text>
                </Pressable>
              </View>

              <Pressable
                onPress={handleSaveDetail}
                style={styles.primaryInkButton}
                accessibilityRole="button"
              >
                <Text style={styles.primaryInkButtonText}>Save</Text>
              </Pressable>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    paddingVertical: Q.space[2],
  },
  sectionTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
  },
  listCard: {
    width: "100%",
  },
  emptyNotice: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
    paddingVertical: Q.space[3],
  },
  todayRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: Q.space[3],
    minHeight: 52,
    gap: Q.space[2],
  },
  todayNameCol: {
    flexShrink: 1,
  },
  stateRow: {
    flexDirection: "row",
    gap: Q.space[1],
  },
  statePill: {
    minHeight: 44,
    minWidth: 52,
    paddingHorizontal: Q.space[2],
    borderRadius: Q.radius.full,
    borderWidth: 1,
    borderColor: Q.color.line,
    alignItems: "center",
    justifyContent: "center",
  },
  statePillSelected: {
    borderColor: Q.accent.brass,
  },
  statePillText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  statePillTextSelected: {
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
  },
  circleCheckSkipped: {
    borderColor: Q.color.lineStrong,
  },
  circleDash: {
    width: 8,
    height: 2,
    borderRadius: 1,
    backgroundColor: Q.color.mute,
  },
  todayRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: Q.space[3],
    flex: 1,
  },
  circleCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Q.color.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  circleCheckFilled: {
    backgroundColor: Q.accent.brass,
    borderColor: Q.accent.brass,
  },
  suppName: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: Q.color.ink,
  },
  suppSub: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
  },
  timingMute: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
  },
  stackRow: {
    paddingVertical: Q.space[3],
    gap: Q.space[2],
  },
  stackInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  stackTitleCol: {
    flex: 1,
  },
  nameWithBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: Q.space[2],
  },
  stackName: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: Q.color.ink,
  },
  stoppedText: {
    color: Q.color.mute,
  },
  stoppedBadge: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    lineHeight: 14,
    color: Q.color.mute,
    borderWidth: 1,
    borderColor: Q.color.line,
    borderRadius: Q.radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  stackSub: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
    marginTop: 2,
  },
  adherenceRow: {
    gap: Q.space[1],
    paddingTop: 4,
  },
  adherenceTrack: {
    flexDirection: "row",
    gap: 1,
  },
  adherenceSeg: {
    flex: 1,
    height: 4,
    borderRadius: 1,
  },
  adherenceText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    lineHeight: 15,
    color: Q.color.mute,
  },
  historyRow: {
    flexDirection: "row",
    gap: 2,
    marginBottom: Q.space[1],
  },
  historyCell: {
    flex: 1,
    height: 16,
    borderRadius: 2,
    backgroundColor: Q.color.line,
  },
  historyTaken: {
    backgroundColor: Q.accent.brass,
  },
  historySkipped: {
    backgroundColor: Q.color.lineStrong,
  },
  retryRow: {
    minHeight: 44,
    justifyContent: "center",
  },
  hairline: {
    height: 1,
    backgroundColor: Q.color.line,
    width: "100%",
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
    maxWidth: 340,
  },
  modalTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: Q.color.ink,
    marginBottom: Q.space[4],
  },
  inputField: {
    height: 48,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: Q.radius.sm,
    paddingHorizontal: Q.space[3],
    fontFamily: Q.font.sansRegular,
    fontSize: 15,
    color: Q.color.ink,
  },
  fieldLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginBottom: Q.space[1],
  },
  timingTabsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Q.space[2],
    marginBottom: Q.space[4],
  },
  timingTab: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: Q.color.line,
    borderRadius: Q.radius.sm,
  },
  timingTabSelected: {
    borderColor: Q.color.ink,
    backgroundColor: Q.color.surface2,
  },
  timingTabText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  timingTabTextSelected: {
    color: Q.color.ink,
    fontWeight: "500",
  },
  primaryInkButton: {
    height: 48,
    backgroundColor: Q.color.ink,
    borderRadius: Q.radius.sm,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    marginTop: Q.space[4],
  },
  primaryInkButtonText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.bg,
    fontWeight: "500",
  },
  detailActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: Q.space[3],
  },
  textActionButton: {
    paddingVertical: Q.space[1],
  },
  textActionLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
});
