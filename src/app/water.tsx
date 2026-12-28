import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Svg, { Line, Rect, Text as SvgText } from "react-native-svg";
import { Trash2 } from "lucide-react-native";

import { HeroStat } from "@/components/ds/hero-stat";
import { ModulePage } from "@/components/ds/module-page";
import { Q } from "@/constants/quiet";
import { getEffectiveTarget } from "@/services/targets";
import {
  addWater,
  getTodayWaterEntries,
  getWaterHistoryTotals,
  removeLastWaterToday,
  removeWaterEntry,
} from "@/storage/repositories/water";
import type { WaterEntry } from "@/types/gymos";
import { dateFromKey, getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

const CUP_SIZES = [150, 250, 350, 500] as const;
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

export default function WaterScreen() {
  const router = useRouter();
  const [entries, setEntries] = useState<WaterEntry[]>([]);
  const [history, setHistory] = useState<{ dateKey: string; totalMl: number }[]>([]);
  const [targetL, setTargetL] = useState<number>(2.5);
  const [cupMl, setCupMl] = useState<number>(250);
  const [customInput, setCustomInput] = useState("");

  const load = useCallback(async () => {
    try {
      const [todayEntries, days, waterTarget] = await Promise.all([
        getTodayWaterEntries(),
        getWaterHistoryTotals(7),
        getEffectiveTarget("water"),
      ]);
      setEntries(todayEntries);
      setHistory(days);
      setTargetL(waterTarget.value);
    } catch {
      setEntries([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const totalMl = entries.reduce((sum, e) => sum + e.amountMl, 0);
  const targetMl = Math.round(targetL * 1000);

  const handleAdd = async (ml: number) => {
    if (!Number.isFinite(ml) || ml < 25 || ml > 3000) {
      showToast("Enter 25–3000 ml");
      return;
    }
    try {
      await addWater(Math.round(ml));
      setCustomInput("");
      await load();
    } catch {
      showToast("Couldn't save water");
    }
  };

  const handleUndo = async () => {
    try {
      const removed = await removeLastWaterToday();
      if (!removed) return;
      await load();
      showToast(`Removed ${removed.amountMl} ml`);
    } catch {
      showToast("Couldn't undo water");
    }
  };

  const handleRemove = async (id: string) => {
    try {
      await removeWaterEntry(getTodayKey(), id);
      await load();
    } catch {
      showToast("Couldn't remove entry");
    }
  };

  const maxBar = Math.max(targetMl, ...history.map((h) => h.totalMl), 1);
  const targetY = 92 - (targetMl / maxBar) * 76;

  return (
    <ModulePage
      title="Water"
      accentColor={Q.accent.cyan}
      onBack={() => router.back()}
    >
      <HeroStat
        value={(totalMl / 1000).toFixed(2)}
        unit={`of ${targetL.toFixed(1)} L`}
        sentence={
          totalMl >= targetMl
            ? "Daily hydration target reached."
            : `${Math.round(targetMl - totalMl)} ml remaining today.`
        }
      />

      {/* Cup size picker */}
      <Text style={styles.sectionTitle}>Cup size</Text>
      <View style={styles.cups}>
        {CUP_SIZES.map((sz) => {
          const active = cupMl === sz;
          return (
            <Pressable
              key={sz}
              accessibilityRole="button"
              onPress={() => setCupMl(sz)}
              style={[styles.cupChip, active && styles.cupChipActive]}
            >
              <Text style={[styles.cupText, active && styles.cupTextActive]}>
                {`${sz} ml`}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Primary quick actions */}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add ${cupMl} ml water`}
          style={[styles.btn, styles.btnPrimary]}
          onPress={() => void handleAdd(cupMl)}
        >
          <Text style={styles.btnPrimaryText}>{`+${cupMl} ml`}</Text>
        </Pressable>
        {entries.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Undo last water log"
            style={styles.btn}
            onPress={() => void handleUndo()}
          >
            <Text style={styles.btnText}>Undo last</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Custom amount */}
      <View style={styles.customRow}>
        <TextInput
          value={customInput}
          onChangeText={setCustomInput}
          placeholder="Custom ml (e.g. 750)"
          placeholderTextColor={Q.color.mute}
          keyboardType="number-pad"
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void handleAdd(Number(customInput.trim()))}
          style={styles.btn}
        >
          <Text style={styles.btnText}>Add</Text>
        </Pressable>
      </View>

      {/* 7-day SVG hydration bar chart */}
      {history.length > 0 ? (
        <View style={styles.chartCard}>
          <Text style={styles.chartLabel}>Last 7 days</Text>
          <Svg width="100%" height={112} viewBox="0 0 320 112">
            <Line
              x1="12"
              y1={targetY}
              x2="308"
              y2={targetY}
              stroke={Q.accent.cyan}
              strokeWidth="1"
              strokeDasharray="4 4"
              opacity={0.6}
            />
            {history.map((day, idx) => {
              const barH = Math.max(4, (day.totalMl / maxBar) * 76);
              const x = 18 + idx * 42;
              const isToday = day.dateKey === getTodayKey();
              const letter = WEEKDAYS[dateFromKey(day.dateKey).getDay()] ?? "";
              return (
                <React.Fragment key={day.dateKey}>
                  <Rect
                    x={x}
                    y={92 - barH}
                    width="24"
                    height={barH}
                    rx="6"
                    fill={day.totalMl >= targetMl ? Q.accent.cyan : Q.color.lineStrong}
                    opacity={isToday ? 1 : 0.78}
                  />
                  <SvgText
                    x={x + 12}
                    y="108"
                    textAnchor="middle"
                    fill={isToday ? Q.color.ink : Q.color.mute}
                    fontSize="10"
                  >
                    {letter}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Today&apos;s logs</Text>
      {entries.length === 0 ? (
        <Text style={styles.empty}>No water logged yet today.</Text>
      ) : (
        <View style={styles.list}>
          {[...entries].reverse().map((entry) => {
            const time = new Date(entry.timestamp).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });
            return (
              <View key={entry.id} style={styles.row}>
                <View>
                  <Text style={styles.rowTitle}>{`${entry.amountMl} ml`}</Text>
                  <Text style={styles.rowMeta}>{time}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${entry.amountMl} ml entry`}
                  hitSlop={10}
                  onPress={() => void handleRemove(entry.id)}
                >
                  <Trash2 size={16} color={Q.color.mute} />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  cups: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 14,
  },
  cupChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  cupChipActive: { borderColor: Q.accent.cyan },
  cupText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
  },
  cupTextActive: { color: Q.color.ink },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },
  customRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 20,
  },
  input: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 12,
    paddingHorizontal: 14,
    color: Q.color.ink,
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
  },
  btn: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  btnPrimary: {
    flex: 1,
    backgroundColor: Q.color.ink,
    borderColor: Q.color.ink,
  },
  btnPrimaryText: {
    color: Q.color.bg,
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
  },
  btnText: {
    color: Q.color.ink,
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
  },
  chartCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.color.line,
    backgroundColor: Q.color.surface,
    padding: 14,
    marginBottom: 22,
    gap: 6,
  },
  chartLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  sectionTitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 18,
    marginBottom: 8,
  },
  empty: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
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
});
