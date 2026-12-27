import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { Q } from "@/constants/quiet";
import type { EraComparison } from "@/services/compass/types";

export type EraViewProps = {
  comparison: EraComparison;
  onBack: () => void;
};

export function EraView({ comparison, onBack }: EraViewProps) {
  const { marker, windowDays, beforeWindow, afterWindow, metrics } = comparison;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.navBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          hitSlop={12}
          style={styles.backBtn}
        >
          <ChevronLeft size={20} color={Q.color.ink} />
          <Text style={styles.backText}>Compass</Text>
        </Pressable>
      </View>

      <Text style={styles.title}>{marker.title}</Text>
      <Text style={styles.summary}>{marker.summary}</Text>
      <Text style={styles.windowInfo}>
        {windowDays} days before ({beforeWindow.from}) vs {windowDays} days after ({afterWindow.to})
      </Text>

      {/* Metrics List */}
      <View style={styles.metricsList}>
        {metrics.map((m) => {
          const sign = m.diffPct !== null && m.diffPct > 0 ? "+" : "";

          return (
            <View key={m.key} style={styles.metricRow}>
              <View style={styles.metricHeader}>
                <Text style={styles.metricLabel}>{m.label}</Text>
                {m.isGateMet && m.diffPct !== null ? (
                  <Text style={styles.diffBadge}>
                    {sign}{m.diffPct}%
                  </Text>
                ) : null}
              </View>

              {m.isGateMet ? (
                <View style={styles.comparisonValues}>
                  <View style={styles.sideBlock}>
                    <Text style={styles.sideLabel}>Before</Text>
                    <Text style={styles.sideValue}>
                      {m.beforeAvg} {m.unit}
                    </Text>
                    <Text style={styles.sideN}>n = {m.beforeN}</Text>
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.sideBlock}>
                    <Text style={styles.sideLabel}>After</Text>
                    <Text style={styles.sideValue}>
                      {m.afterAvg} {m.unit}
                    </Text>
                    <Text style={styles.sideN}>n = {m.afterN}</Text>
                  </View>
                </View>
              ) : (
                <Text style={styles.notEnoughData}>Not enough data yet</Text>
              )}
            </View>
          );
        })}
      </View>

      {/* Required footer */}
      <View style={styles.footerWrap}>
        <Text style={styles.footerText}>A comparison, not a cause.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 48,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
  },
  backText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.ink,
  },
  title: {
    fontFamily: Q.font.displayMedium,
    fontSize: 24,
    lineHeight: 28,
    color: Q.color.ink,
  },
  summary: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    marginTop: 4,
  },
  windowInfo: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 6,
    marginBottom: 24,
  },
  metricsList: {
    gap: 16,
  },
  metricRow: {
    borderBottomWidth: 1,
    borderColor: Q.color.line,
    paddingBottom: 16,
  },
  metricHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  metricLabel: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.ink,
    fontWeight: "500",
  },
  diffBadge: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.accent.brass,
    fontWeight: "600",
  },
  comparisonValues: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  sideBlock: {
    flex: 1,
  },
  sideLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  sideValue: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    color: Q.color.ink,
    marginTop: 2,
    fontWeight: "500",
  },
  sideN: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
    marginTop: 2,
  },
  divider: {
    width: 1,
    height: 36,
    backgroundColor: Q.color.line,
    marginHorizontal: 16,
  },
  notEnoughData: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    fontStyle: "italic",
    marginTop: 4,
  },
  footerWrap: {
    marginTop: 32,
    alignItems: "center",
  },
  footerText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
});
