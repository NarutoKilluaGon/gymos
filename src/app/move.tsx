import React, { useCallback, useState } from "react";
import {
  Linking,
  Modal,
  Platform,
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
import {
  getAllSteps,
  getTodaySteps,
  setStepsForDate,
} from "@/storage/repositories/steps";
import {
  getStepTarget,
  setStepTarget,
} from "@/storage/repositories/preferences";
import {
  getStepPermissionStatus,
  requestStepPermission,
  type StepPermissionStatus,
} from "@/services/steps";
import { addDaysToKey, getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";
import {
  extraStepBonusKcal,
  STEP_BASELINE_MIDPOINTS,
  type StepBaselineBand,
} from "@/services/nourish/adaptive-tdee";
import { peekAccountMeta } from "@/storage/repositories/account";

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

export default function MoveScreen() {
  const router = useRouter();
  const [steps, setSteps] = useState(0);
  const [target, setTarget] = useState(8000);
  const [history, setHistory] = useState<Record<string, number>>({});
  const [permissionStatus, setPermissionStatus] =
    useState<StepPermissionStatus>("not_granted");
  const [showTargetModal, setShowTargetModal] = useState(false);
  const [targetInput, setTargetInput] = useState("8000");
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [baselineBand, setBaselineBand] = useState<StepBaselineBand>("normal");

  const loadData = useCallback(async () => {
    const [currentSteps, stepGoal, allSteps, perm, meta] = await Promise.all([
      getTodaySteps(),
      getStepTarget(),
      getAllSteps(),
      getStepPermissionStatus(),
      peekAccountMeta().catch(() => null),
    ]);

    setSteps(currentSteps);
    setTarget(stepGoal);
    setTargetInput(String(stepGoal));
    setHistory(allSteps);
    setPermissionStatus(perm);
    if (meta?.stepBaselineBand) setBaselineBand(meta.stepBaselineBand);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  const handleRequestPermission = async () => {
    const nextStatus = await requestStepPermission();
    setPermissionStatus(nextStatus);
    await loadData();
  };

  const handleOpenSettings = () => {
    void Linking.openSettings();
  };

  const handleSaveTarget = async () => {
    const parsed = parseInt(targetInput, 10);
    if (!isNaN(parsed) && parsed > 0) {
      await setStepTarget(parsed);
      setTarget(parsed);
    }
    setShowTargetModal(false);
  };

  /** Manual entry: the fallback when the sensor is absent or denied. */
  const handleSaveManual = async () => {
    const parsed = parseInt(manualInput, 10);

    if (!Number.isFinite(parsed) || parsed < 0) {
      showToast("Enter a step count");
      return;
    }

    try {
      await setStepsForDate(getTodayKey(), parsed, "manual");
      await loadData();
      setShowManualModal(false);
      setManualInput("");
      showToast("Steps logged", "success");
    } catch {
      showToast("Couldn't save steps");
    }
  };

  const manualLink = (
    <Pressable
      onPress={() => setShowManualModal(true)}
      accessibilityRole="button"
      accessibilityLabel="Log steps manually"
      style={styles.manualButton}
    >
      <Text style={styles.manualButtonText}>Log steps manually</Text>
    </Pressable>
  );

  const manualModal = (
    <Modal
      visible={showManualModal}
      transparent
      animationType="fade"
      onRequestClose={() => setShowManualModal(false)}
    >
      <Pressable
        style={styles.modalOverlay}
        onPress={() => setShowManualModal(false)}
      >
        <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.modalTitle}>Steps today</Text>
          <View style={styles.targetInputRow}>
            <TextInput
              value={manualInput}
              onChangeText={setManualInput}
              keyboardType="numeric"
              style={styles.targetInput}
              placeholder="8000"
              placeholderTextColor={Q.color.mute}
              accessibilityLabel="Manual step count"
            />
            <Text style={styles.targetUnit}>steps</Text>
          </View>
          <View style={styles.modalActions}>
            <Pressable
              onPress={() => setShowManualModal(false)}
              style={styles.modalCancel}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleSaveManual}
              style={styles.modalSave}
              accessibilityRole="button"
              accessibilityLabel="Save manual steps"
            >
              <Text style={styles.modalSaveText}>Save</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );

  // State: unavailable
  if (permissionStatus === "unavailable") {
    return (
      <ModulePage
        title="Move"
        accentColor={Q.accent.periwinkle}
        onBack={() => router.back()}
        hero={
          <HeroStat
            value="--"
            unit="steps"
            sentence="Step tracking is not supported on this phone."
          />
        }
      >
        <View style={styles.stateContainer}>
          <Text style={styles.stateNotice}>
            Your device does not have a pedometer step counter sensor available.
          </Text>
          {manualLink}
        </View>
        {manualModal}
      </ModulePage>
    );
  }

  // State: blocked
  if (permissionStatus === "blocked") {
    return (
      <ModulePage
        title="Move"
        accentColor={Q.accent.periwinkle}
        onBack={() => router.back()}
        hero={
          <HeroStat
            value="--"
            unit="steps"
            sentence="Step tracking permission is blocked."
          />
        }
      >
        <View style={styles.stateContainer}>
          <Text style={styles.stateNotice}>
            Physical activity permission was denied. Open device settings to enable
            background step tracking.
          </Text>
          <Pressable
            onPress={handleOpenSettings}
            style={styles.openSettingsButton}
            accessibilityRole="button"
          >
            <Text style={styles.openSettingsText}>Open settings</Text>
          </Pressable>
          {manualLink}
        </View>
        {manualModal}
      </ModulePage>
    );
  }

  // State: not granted
  if (permissionStatus === "not_granted") {
    return (
      <ModulePage
        title="Move"
        accentColor={Q.accent.periwinkle}
        onBack={() => router.back()}
        hero={
          <HeroStat
            value="--"
            unit="steps"
            sentence="Step tracking is not enabled."
          />
        }
        primaryAction={{
          label: "Enable step tracking",
          onPress: handleRequestPermission,
        }}
      >
        <View style={styles.stateContainer}>
          <Text style={styles.stateNotice}>
            Allow activity recognition to count your steps throughout the day.
          </Text>
          {manualLink}
        </View>
        {manualModal}
      </ModulePage>
    );
  }

  // Granted: full view
  const remaining = target - steps;
  const sentence =
    remaining <= 0
      ? "Goal reached."
      : `${remaining.toLocaleString()} to go.`;

  const isAndroid = Platform.OS === "android";
  const displayUnit = isAndroid ? "steps (approx.)" : "steps";

  // Past 7 days weekbars
  const today = getTodayKey();
  const past7DaysKeys = Array.from({ length: 7 }, (_, i) =>
    addDaysToKey(today, -6 + i),
  );

  let daysAtGoal = 0;
  const weekData: WeekDayBarData[] = past7DaysKeys.map((key) => {
    const dayDate = new Date(key + "T12:00:00");
    const dayLetter = WEEKDAY_LETTERS[dayDate.getDay()];
    const count = key === today ? steps : (history[key] ?? 0);
    if (count >= target) daysAtGoal += 1;
    return {
      day: dayLetter,
      value: count,
      isToday: key === today,
    };
  });

  return (
    <ModulePage
      title="Move"
      accentColor={Q.accent.periwinkle}
      onBack={() => router.back()}
      contextText={`Goal ${target.toLocaleString()}`}
      onContextPress={() => setShowTargetModal(true)}
      hero={
        <HeroStat
          value={steps.toLocaleString()}
          unit={displayUnit}
          sentence={(() => {
            const bonus = extraStepBonusKcal({
              steps,
              baselineBand,
              weightKg: 70,
            });
            return bonus > 0
              ? `${sentence} · +${bonus} kcal above your ${STEP_BASELINE_MIDPOINTS[baselineBand].toLocaleString()} baseline.`
              : `${sentence} · Baseline band: ${STEP_BASELINE_MIDPOINTS[baselineBand].toLocaleString()} steps/day.`;
          })()}
        />
      }
      secondaryActions={manualLink}
      chart={
        <View style={styles.chartContainer}>
          <WeekBars
            data={weekData}
            target={target}
            accent={Q.accent.periwinkle}
            height={110}
          />
          <Text style={styles.chartFootnote}>
            Days at goal this week: {daysAtGoal} of 7
          </Text>
          {isAndroid ? (
            <Text style={styles.androidDisclaimer}>
              Counted while GymOS is running
            </Text>
          ) : null}
        </View>
      }
    >
      {manualModal}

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
            <Text style={styles.modalTitle}>Daily Step Goal</Text>
            <View style={styles.targetInputRow}>
              <TextInput
                value={targetInput}
                onChangeText={setTargetInput}
                keyboardType="numeric"
                style={styles.targetInput}
                placeholder="8000"
                placeholderTextColor={Q.color.mute}
              />
              <Text style={styles.targetUnit}>steps</Text>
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
  androidDisclaimer: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    color: Q.color.mute,
    marginTop: 4,
    fontStyle: "italic",
  },
  stateContainer: {
    paddingVertical: Q.space[6],
    alignItems: "center",
    gap: Q.space[4],
  },
  stateNotice: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
    textAlign: "center",
  },
  openSettingsButton: {
    paddingVertical: Q.space[2],
    paddingHorizontal: Q.space[3],
  },
  openSettingsText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.accent.periwinkle,
  },
  manualButton: {
    minHeight: 44,
    paddingHorizontal: Q.space[3],
    alignItems: "center",
    justifyContent: "center",
  },
  manualButtonText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.accent.periwinkle,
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
    width: 120,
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
