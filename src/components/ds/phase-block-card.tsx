import React, { useCallback, useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Q } from "@/constants/quiet";
import {
  createForgePhase,
  createNourishPhase,
  endPhase,
  getActivePhase,
  linkPlanToForgePhase,
  phaseProgress,
} from "@/storage/repositories/phases";
import type { MuscleGroup } from "@/data/exercises";
import type {
  ForgePhaseKind,
  ForgeTargetPhase,
  NourishPhaseKind,
  NourishTargetPhase,
  PhaseDomain,
  TargetPhase,
} from "@/types/phases";
import { addDaysToKey, getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

const FORGE_GOALS: readonly { value: ForgePhaseKind; label: string }[] = [
  { value: "muscleFocus", label: "Muscle focus" },
  { value: "strength", label: "Strength" },
  { value: "volume", label: "Volume" },
  { value: "consistency", label: "Consistency" },
  { value: "deload", label: "Deload" },
];

const NOURISH_GOALS: readonly { value: NourishPhaseKind; label: string; defaultRateKg: number; kcalDelta: number }[] = [
  { value: "cut", label: "Deficit (cut)", defaultRateKg: -0.4, kcalDelta: -400 },
  { value: "miniCut", label: "Mini-cut", defaultRateKg: -0.6, kcalDelta: -600 },
  { value: "leanBulk", label: "Lean bulk", defaultRateKg: 0.25, kcalDelta: 250 },
  { value: "maintain", label: "Maintenance", defaultRateKg: 0, kcalDelta: 0 },
  { value: "refeed", label: "Refeed", defaultRateKg: 0, kcalDelta: 150 },
];

const WEEK_OPTIONS = [2, 4, 6, 8, 12, 16] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type SimplePlanRef = { id: string; name: string };

export function PhaseBlockCard({
  domain,
  accentColor,
  defaultKcal = 2200,
  defaultProtein = 140,
  defaultWeeklyRateKg = 0,
  plans = [],
  activePlanId,
  onCreatePlanForBlock,
  onActivatePlan,
  onNourishApplyTargets,
  onNourishReturnMaintenance,
  onPhaseChanged,
}: {
  domain: PhaseDomain;
  accentColor: string;
  defaultKcal?: number;
  defaultProtein?: number;
  defaultWeeklyRateKg?: number;
  /** Forge-only: saved plans & callbacks to link/create a dedicated block plan. */
  plans?: readonly SimplePlanRef[];
  activePlanId?: string;
  onCreatePlanForBlock?: (name: string) => Promise<string | null>;
  onActivatePlan?: (planId: string) => void;
  /** Nourish-only: optional target sync callbacks. */
  onNourishApplyTargets?: (next: { kcal: number; weeklyRateKg: number; description: string }) => void;
  onNourishReturnMaintenance?: () => void;
  onPhaseChanged?: (phase: TargetPhase | null) => void;
}) {
  const [phase, setPhase] = useState<TargetPhase | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [forgeKind, setForgeKind] = useState<ForgePhaseKind>("muscleFocus");
  const [nourishKind, setNourishKind] = useState<NourishPhaseKind>("cut");
  const [startDate, setStartDate] = useState(() => getTodayKey());
  const [endDate, setEndDate] = useState(() => addDaysToKey(getTodayKey(), 56));
  const [weeks, setWeeks] = useState<number>(8);
  const [focusNote, setFocusNote] = useState("");
  const [blockKcal, setBlockKcal] = useState(String(defaultKcal));
  // Forge plan choice: "new" creates a dedicated plan; "default" keeps activePlanId; otherwise planId
  const [planChoice, setPlanChoice] = useState<string>("new");

  const load = useCallback(async () => {
    try {
      const active = await getActivePhase(domain);
      setPhase(active);
      onPhaseChanged?.(active);
    } catch {
      setPhase(null);
    }
  }, [domain, onPhaseChanged]);

  useEffect(() => {
    void load();
  }, [load]);

  const openModal = () => {
    const today = getTodayKey();
    setStartDate(today);
    setEndDate(addDaysToKey(today, weeks * 7));
    if (domain === "nourish") {
      const preset = NOURISH_GOALS.find((g) => g.value === nourishKind);
      setBlockKcal(String(Math.max(1200, Math.round(defaultKcal + (preset?.kcalDelta ?? 0)))));
    } else {
      setPlanChoice(onCreatePlanForBlock ? "new" : "default");
    }
    setModalOpen(true);
  };

  const applyWeeks = (w: number) => {
    setWeeks(w);
    const base = DATE_RE.test(startDate) ? startDate : getTodayKey();
    setEndDate(addDaysToKey(base, w * 7));
  };

  const handleStart = async () => {
    const today = getTodayKey();
    const validStart = DATE_RE.test(startDate.trim()) ? startDate.trim() : today;
    const validEnd =
      DATE_RE.test(endDate.trim()) && endDate.trim() > validStart
        ? endDate.trim()
        : addDaysToKey(validStart, weeks * 7);

    const trimmedTitle =
      title.trim() ||
      (domain === "forge"
        ? `${weeks}-week ${FORGE_GOALS.find((g) => g.value === forgeKind)?.label.toLowerCase() ?? forgeKind}`
        : `${weeks}-week ${NOURISH_GOALS.find((g) => g.value === nourishKind)?.label.toLowerCase() ?? nourishKind}`);

    try {
      let created: TargetPhase;
      if (domain === "forge") {
        let linkedPlanId: string | undefined;
        const savedDefaultPlanId = activePlanId;

        if (planChoice === "new" && onCreatePlanForBlock) {
          const newId = await onCreatePlanForBlock(trimmedTitle);
          if (newId) linkedPlanId = newId;
        } else if (planChoice !== "default" && planChoice !== "new") {
          linkedPlanId = planChoice;
          onActivatePlan?.(planChoice);
        }

        created = await createForgePhase({
          title: trimmedTitle,
          kind: forgeKind,
          startDate: validStart,
          endDate: validEnd,
          ...(focusNote.trim()
            ? { priorityMuscles: [focusNote.trim() as MuscleGroup] }
            : {}),
          ...(linkedPlanId ? { planId: linkedPlanId } : {}),
          ...(savedDefaultPlanId ? { defaultPlanId: savedDefaultPlanId } : {}),
        });
      } else {
        const preset = NOURISH_GOALS.find((g) => g.value === nourishKind);
        const parsedKcal = Number(blockKcal.trim());
        const targetKcal =
          Number.isFinite(parsedKcal) && parsedKcal >= 1200 && parsedKcal <= 6000
            ? Math.round(parsedKcal)
            : defaultKcal;
        const rateKg = preset?.defaultRateKg ?? defaultWeeklyRateKg;

        created = await createNourishPhase({
          title: trimmedTitle,
          kind: nourishKind,
          startDate: validStart,
          endDate: validEnd,
          targetKcal,
          proteinFloorG: defaultProtein,
          weeklyRateKg: rateKg,
          ...(focusNote.trim() ? { notes: focusNote.trim() } : {}),
        });
        onNourishApplyTargets?.({
          kcal: targetKcal,
          weeklyRateKg: rateKg,
          description: `Started ${trimmedTitle} (${validStart} to ${validEnd})`,
        });
      }

      setPhase(created);
      onPhaseChanged?.(created);
      setModalOpen(false);
      setTitle("");
      setFocusNote("");
      showToast("Goal block started", "success");
    } catch {
      showToast("Couldn't start block");
    }
  };

  const handleEnd = async () => {
    if (!phase) return;
    try {
      const current = phase;
      await endPhase(current.id, "completed");
      setPhase(null);
      onPhaseChanged?.(null);

      if (current.domain === "forge") {
        const forgePhase = current as ForgeTargetPhase;
        if (forgePhase.defaultPlanId && forgePhase.defaultPlanId !== activePlanId) {
          onActivatePlan?.(forgePhase.defaultPlanId);
          const fallbackName = plans.find((p) => p.id === forgePhase.defaultPlanId)?.name;
          showToast(
            fallbackName
              ? `Block ended — back to ${fallbackName}`
              : "Block ended — restored default plan",
            "success",
          );
          return;
        }
        showToast("Training block ended", "success");
      } else {
        onNourishReturnMaintenance?.();
        showToast("Block ended — back to maintenance default", "success");
      }
    } catch {
      showToast("Couldn't end block");
    }
  };

  const handleNudgeCreatePlan = async () => {
    if (!phase || phase.domain !== "forge" || !onCreatePlanForBlock) return;
    const newId = await onCreatePlanForBlock(phase.title);
    if (newId) {
      const updated = await linkPlanToForgePhase(phase.id, newId);
      if (updated) {
        setPhase(updated);
        onPhaseChanged?.(updated);
      }
      showToast(`Created plan "${phase.title}"`, "success");
    }
  };

  const todayKey = getTodayKey();
  const progress = phase ? phaseProgress(phase, todayKey) : null;
  const expired = Boolean(phase && todayKey > phase.endDate);
  const activePlanName = plans.find((p) => p.id === activePlanId)?.name;
  const forgePhase = phase?.domain === "forge" ? (phase as ForgeTargetPhase) : null;
  const nourishPhase = phase?.domain === "nourish" ? (phase as NourishTargetPhase) : null;
  const linkedPlanName = forgePhase?.planId
    ? plans.find((p) => p.id === forgePhase.planId)?.name
    : undefined;
  const usingDefaultInForgeBlock = Boolean(
    forgePhase && !forgePhase.planId && onCreatePlanForBlock,
  );

  return (
    <>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.eyebrow}>
            {domain === "forge" ? "Training block" : "Nutrition goal block"}
          </Text>
          {phase ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`End ${phase.title}`}
              onPress={() => void handleEnd()}
              hitSlop={8}
            >
              <Text style={[styles.actionLink, { color: expired ? accentColor : Q.color.mute }]}>
                {expired
                  ? domain === "nourish"
                    ? "Return to maintenance"
                    : "Restore default plan"
                  : "End block"}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Start ${domain} block`}
              onPress={openModal}
              hitSlop={8}
            >
              <Text style={[styles.actionLink, { color: accentColor }]}>Start block</Text>
            </Pressable>
          )}
        </View>

        {phase && progress ? (
          <View style={styles.activeBody}>
            <Text style={styles.title}>{phase.title}</Text>
            <Text style={styles.meta}>
              {expired
                ? `Ended ${phase.endDate} · tap above to wrap up`
                : `Week ${progress.currentWeek} of ${progress.totalWeeks} · ${progress.elapsedDays}/${progress.totalDays} days (${phase.startDate} to ${phase.endDate})`}
            </Text>
            {nourishPhase ? (
              <Text style={styles.meta}>
                {`Target: ${nourishPhase.targetKcal.toLocaleString()} kcal · ${nourishPhase.weeklyRateKg === 0 ? "Maintenance" : `${nourishPhase.weeklyRateKg > 0 ? "+" : ""}${nourishPhase.weeklyRateKg} kg/week`}`}
              </Text>
            ) : null}
            {forgePhase ? (
              <View style={styles.metaRow}>
                <Text style={styles.meta}>
                  {linkedPlanName
                    ? `Plan for this block: ${linkedPlanName}`
                    : `Running default plan${activePlanName ? `: ${activePlanName}` : ""}`}
                </Text>
                {usingDefaultInForgeBlock ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleNudgeCreatePlan()}
                  >
                    <Text style={[styles.nudgeLink, { color: accentColor }]}>
                      Create a dedicated plan for this block ›
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    backgroundColor: accentColor,
                    width: `${Math.max(4, Math.min(100, progress.elapsedPct))}%`,
                  },
                ]}
              />
            </View>
          </View>
        ) : (
          <Text style={styles.empty}>
            {domain === "forge"
              ? `Default working plan active${activePlanName ? ` (${activePlanName})` : ""}. Set a dated target block to create a dedicated plan for that period.`
              : "Active default: Maintenance. Start a dated deficit or bulk block with start and end dates."}
          </Text>
        )}
      </View>

      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setModalOpen(false)} />
          <View style={styles.sheet}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              <Text style={styles.sheetTitle}>
                {domain === "forge" ? "Start training block" : "Start nutrition goal block"}
              </Text>

              <Text style={styles.fieldLabel}>Title</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={domain === "forge" ? "e.g. Chest focus" : "e.g. Summer deficit"}
                placeholderTextColor={Q.color.mute}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Goal</Text>
              <View style={styles.chips}>
                {(domain === "forge" ? FORGE_GOALS : NOURISH_GOALS).map((opt) => {
                  const active =
                    domain === "forge" ? forgeKind === opt.value : nourishKind === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="button"
                      onPress={() => {
                        if (domain === "forge") {
                          setForgeKind(opt.value as ForgePhaseKind);
                        } else {
                          const nOpt = opt as (typeof NOURISH_GOALS)[number];
                          setNourishKind(nOpt.value);
                          setBlockKcal(String(Math.max(1200, Math.round(defaultKcal + nOpt.kcalDelta))));
                        }
                      }}
                      style={[styles.chip, active && { borderColor: accentColor }]}
                    >
                      <Text style={[styles.chipText, active && { color: Q.color.ink }]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Duration</Text>
              <View style={styles.chips}>
                {WEEK_OPTIONS.map((w) => (
                  <Pressable
                    key={w}
                    accessibilityRole="button"
                    onPress={() => applyWeeks(w)}
                    style={[styles.chip, weeks === w && { borderColor: accentColor }]}
                  >
                    <Text style={[styles.chipText, weeks === w && { color: Q.color.ink }]}>
                      {`${w}w`}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.dateRow}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.fieldLabel}>Start date</Text>
                  <TextInput
                    value={startDate}
                    onChangeText={setStartDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={Q.color.mute}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.fieldLabel}>End date</Text>
                  <TextInput
                    value={endDate}
                    onChangeText={setEndDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={Q.color.mute}
                    style={styles.input}
                  />
                </View>
              </View>

              {domain === "nourish" ? (
                <>
                  <Text style={styles.fieldLabel}>Block daily calories (kcal)</Text>
                  <TextInput
                    value={blockKcal}
                    onChangeText={setBlockKcal}
                    keyboardType="number-pad"
                    placeholder="2000"
                    placeholderTextColor={Q.color.mute}
                    style={styles.input}
                  />
                  <Text style={styles.meta}>
                    Outside this block, Nourish defaults to maintenance.
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.fieldLabel}>Plan for this block</Text>
                  <View style={styles.chips}>
                    {onCreatePlanForBlock ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setPlanChoice("new")}
                        style={[styles.chip, planChoice === "new" && { borderColor: accentColor }]}
                      >
                        <Text style={[styles.chipText, planChoice === "new" && { color: Q.color.ink }]}>
                          Create new plan
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPlanChoice("default")}
                      style={[styles.chip, planChoice === "default" && { borderColor: accentColor }]}
                    >
                      <Text style={[styles.chipText, planChoice === "default" && { color: Q.color.ink }]}>
                        {activePlanName ? `Keep ${activePlanName}` : "Keep default plan"}
                      </Text>
                    </Pressable>
                    {plans
                      .filter((p) => p.id !== activePlanId)
                      .map((p) => (
                        <Pressable
                          key={p.id}
                          accessibilityRole="button"
                          onPress={() => setPlanChoice(p.id)}
                          style={[styles.chip, planChoice === p.id && { borderColor: accentColor }]}
                        >
                          <Text style={[styles.chipText, planChoice === p.id && { color: Q.color.ink }]}>
                            {p.name}
                          </Text>
                        </Pressable>
                      ))}
                  </View>
                  <Text style={styles.meta}>
                    {planChoice === "new"
                      ? "Creates a dedicated plan for these dates and switches back to your default plan when the block ends."
                      : "Runs your chosen working plan for the duration of this block."}
                  </Text>
                </>
              )}

              <Text style={styles.fieldLabel}>
                {domain === "forge" ? "Priority muscle (optional)" : "Note (optional)"}
              </Text>
              <TextInput
                value={focusNote}
                onChangeText={setFocusNote}
                placeholder={domain === "forge" ? "e.g. Chest" : "e.g. High protein on training days"}
                placeholderTextColor={Q.color.mute}
                style={styles.input}
              />

              <View style={styles.sheetActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleStart()}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>Start block</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setModalOpen(false)}
                  style={styles.ghostBtn}
                >
                  <Text style={styles.ghostBtnText}>Cancel</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
    paddingVertical: 14,
    marginVertical: 8,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  eyebrow: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  actionLink: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
  },
  activeBody: { marginTop: 8, gap: 6 },
  title: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    color: Q.color.ink,
  },
  metaRow: { gap: 4 },
  meta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    lineHeight: 17,
  },
  nudgeLink: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
  },
  track: {
    height: 3,
    backgroundColor: Q.color.line,
    borderRadius: 2,
    marginTop: 4,
    overflow: "hidden",
  },
  fill: {
    height: 3,
    borderRadius: 2,
  },
  empty: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 6,
    lineHeight: 19,
  },
  modal: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },
  sheet: {
    maxHeight: "88%",
    backgroundColor: Q.color.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 34,
  },
  sheetTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 20,
    color: Q.color.ink,
    marginBottom: 4,
  },
  fieldLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 4,
  },
  dateRow: {
    flexDirection: "row",
    gap: 10,
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 12,
    paddingHorizontal: 14,
    color: Q.color.ink,
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  chipText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
  },
  sheetActions: {
    marginTop: 12,
    gap: 8,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: Q.color.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.bg,
  },
  ghostBtn: {
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostBtnText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
  },
});
