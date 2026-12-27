import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Trash2 } from "lucide-react-native";

import { HeroStat } from "@/components/ds/hero-stat";
import { ModulePage } from "@/components/ds/module-page";
import { DAILY_TARGETS } from "@/constants/targets";
import { Q } from "@/constants/quiet";
import { getTodayKey } from "@/utils/date";
import {
  addWater,
  getTodayWaterEntries,
  removeLastWaterToday,
  removeWaterEntry,
} from "@/storage/repositories/water";
import type { WaterEntry } from "@/types/gymos";
import { showToast } from "@/utils/toast";

export default function WaterScreen() {
  const router = useRouter();
  const [entries, setEntries] = useState<WaterEntry[]>([]);

  const load = useCallback(async () => {
    try {
      setEntries(await getTodayWaterEntries());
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
  const targetMl = DAILY_TARGETS.waterL * 1000;

  const handleAdd = async (ml: number) => {
    try {
      await addWater(ml);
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

  return (
    <ModulePage
      title="Water"
      accentColor={Q.accent.cyan}
      onBack={() => router.back()}
    >
      <HeroStat
        value={(totalMl / 1000).toFixed(2)}
        unit={`of ${DAILY_TARGETS.waterL.toFixed(1)} L`}
        sentence={
          totalMl >= targetMl
            ? "Daily hydration target reached."
            : `${Math.round(targetMl - totalMl)} ml remaining today.`
        }
      />

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add 250 ml water"
          style={[styles.btn, styles.btnPrimary]}
          onPress={() => void handleAdd(250)}
        >
          <Text style={styles.btnPrimaryText}>+250 ml</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add 500 ml water"
          style={styles.btn}
          onPress={() => void handleAdd(500)}
        >
          <Text style={styles.btnText}>+500 ml</Text>
        </Pressable>
        {entries.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Undo last water log"
            style={styles.btn}
            onPress={() => void handleUndo()}
          >
            <Text style={styles.btnText}>Undo</Text>
          </Pressable>
        ) : null}
      </View>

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
                  <Text style={styles.rowTitle}>{entry.amountMl} ml</Text>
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
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 20,
    marginBottom: 28,
  },
  btn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  btnPrimary: {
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
