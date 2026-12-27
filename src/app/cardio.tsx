import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { HeroStat } from "@/components/ds/hero-stat";
import { ModulePage } from "@/components/ds/module-page";
import { Q } from "@/constants/quiet";
import {
  extraStepBonusKcal,
  STEP_BASELINE_MIDPOINTS,
  type StepBaselineBand,
} from "@/services/nourish/adaptive-tdee";
import { estimateCardio } from "@/services/nourish/cardio";
import { getAccountMeta } from "@/storage/repositories/account";
import { addCardioLog, getCardioMap } from "@/storage/repositories/nourish-cardio";
import { getTodaySteps } from "@/storage/repositories/steps";
import type { CardioLog } from "@/types/nourish";
import { getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

const QUICK_PRESETS = [
  { label: "Walk 30 min", query: "30 min walk" },
  { label: "Run 5 km", query: "5 km run" },
  { label: "Cycle 30 min", query: "30 min cycling at 22 km/h" },
  { label: "15 floors up & down", query: "15 floors up and down" },
] as const;

export default function CardioScreen() {
  const router = useRouter();
  const [todayCardio, setTodayCardio] = useState<CardioLog[]>([]);
  const [steps, setSteps] = useState(0);
  const [band, setBand] = useState<StepBaselineBand>("normal");

  const load = useCallback(async () => {
    try {
      const todayKey = getTodayKey();
      const [cardioMap, stepCount, meta] = await Promise.all([
        getCardioMap(),
        getTodaySteps(),
        getAccountMeta(),
      ]);
      setTodayCardio(cardioMap[todayKey] ?? []);
      setSteps(stepCount);
      if (meta.stepBaselineBand) setBand(meta.stepBaselineBand);
    } catch {
      setTodayCardio([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const handleQuickPreset = async (query: string) => {
    const est = estimateCardio(query, 70);
    if (!est) return;
    try {
      await addCardioLog(getTodayKey(), {
        activity: est.activity,
        name: est.name,
        detail: est.detail,
        minutes: est.minutes,
        kcal: est.kcal,
      });
      await load();
      showToast(`${est.name} logged`, "success");
    } catch {
      showToast("Couldn't log cardio");
    }
  };

  const cardioKcal = todayCardio.reduce((sum, c) => sum + (c.kcal ?? 0), 0);
  const stepBonusKcal = extraStepBonusKcal({
    steps,
    baselineBand: band,
    weightKg: 70,
  });
  const totalKcal = Math.round(cardioKcal + stepBonusKcal);

  return (
    <ModulePage
      title="Cardio"
      accentColor={Q.accent.periwinkle}
      onBack={() => router.back()}
    >
      <HeroStat
        value={String(totalKcal)}
        unit="bonus kcal"
        sentence={`Logged cardio plus steps above your ${STEP_BASELINE_MIDPOINTS[band].toLocaleString()}/day baseline.`}
      />

      <Text style={[styles.sectionTitle, { marginTop: 20 }]}>Quick add</Text>
      <View style={styles.presets}>
        {QUICK_PRESETS.map((preset) => (
          <Pressable
            key={preset.label}
            accessibilityRole="button"
            accessibilityLabel={`Quick log ${preset.label}`}
            onPress={() => void handleQuickPreset(preset.query)}
            style={styles.presetChip}
          >
            <Text style={styles.presetText}>{preset.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Daily walking steps</Text>
        <Text style={styles.cardValue}>{steps.toLocaleString()} steps</Text>
        <Text style={styles.cardMeta}>
          {stepBonusKcal > 0
            ? `+${stepBonusKcal} kcal above your baseline band (prevents Mifflin–St Jeor double-counting).`
            : `Within your ${STEP_BASELINE_MIDPOINTS[band].toLocaleString()} baseline band — already accounted for in maintenance.`}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/move")}
          style={styles.linkBtn}
        >
          <Text style={styles.linkText}>Open Move ›</Text>
        </Pressable>
      </View>

      <Text style={styles.sectionTitle}>Today&apos;s cardio logs</Text>
      {todayCardio.length === 0 ? (
        <Text style={styles.empty}>
          No cardio sessions logged today. Tap a preset above or log custom cardio in Forge.
        </Text>
      ) : (
        <View style={styles.list}>
          {todayCardio.map((entry) => (
            <View key={entry.id} style={styles.row}>
              <View>
                <Text style={styles.rowTitle}>{entry.name}</Text>
                <Text style={styles.rowMeta}>{entry.detail || "Logged cardio"}</Text>
              </View>
              <Text style={styles.rowValue}>{Math.round(entry.kcal ?? 0)} kcal</Text>
            </View>
          ))}
        </View>
      )}
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  presets: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
  },
  presetText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.ink,
  },
  card: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
    paddingVertical: 16,
    marginTop: 18,
    marginBottom: 24,
  },
  cardTitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  cardValue: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 22,
    color: Q.color.ink,
    marginTop: 4,
  },
  cardMeta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 6,
    lineHeight: 19,
  },
  linkBtn: { marginTop: 10, alignSelf: "flex-start" },
  linkText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.accent.periwinkle,
  },
  sectionTitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginBottom: 10,
  },
  empty: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    lineHeight: 20,
  },
  list: {
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  rowTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    color: Q.color.ink,
  },
  rowMeta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 2,
  },
  rowValue: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 15,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
});
