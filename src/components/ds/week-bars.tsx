import React from "react";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { Q } from "@/constants/quiet";

export type WeekDayBarData = {
  day: string; // e.g. "M", "T", "W"
  value: number;
  isToday?: boolean;
};

export type WeekBarsProps = {
  data: WeekDayBarData[]; // 7 items
  target?: number;
  max?: number;
  accent?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function WeekBars({
  data,
  target,
  max: customMax,
  accent = Q.accent.brass,
  height = 110,
  style,
  testID,
}: WeekBarsProps) {
  const maxVal = Math.max(
    customMax ?? 0,
    target ?? 0,
    ...data.map((d) => d.value),
    1,
  );

  const targetRatio = target !== undefined ? Math.min(1, target / maxVal) : null;
  const targetBottom = targetRatio !== null ? targetRatio * height : null;

  return (
    <View style={[styles.root, style]} testID={testID}>
      <View style={[styles.chartArea, { height }]}>
        {/* Target tick line across all columns */}
        {targetBottom !== null ? (
          <View
            style={[
              styles.targetLine,
              {
                bottom: targetBottom,
              },
            ]}
          />
        ) : null}

        {/* 7 Columns */}
        <View style={styles.columnsRow}>
          {data.map((item, index) => {
            const barRatio = Math.min(1, Math.max(0, item.value / maxVal));
            const barHeight = Math.round(barRatio * height);

            return (
              <View key={`${item.day}-${index}`} style={styles.colContainer}>
                <View style={styles.track}>
                  {barHeight > 0 ? (
                    <View
                      style={[
                        styles.bar,
                        {
                          height: barHeight,
                          backgroundColor: accent,
                        },
                      ]}
                    />
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      </View>

      {/* Weekday letters below */}
      <View style={styles.labelsRow}>
        {data.map((item, index) => (
          <View key={`label-${item.day}-${index}`} style={styles.labelCol}>
            <Text
              style={[
                styles.dayLabel,
                item.isToday ? styles.dayLabelToday : styles.dayLabelMute,
              ]}
            >
              {item.day}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: "100%",
    paddingVertical: Q.space[3],
  },
  chartArea: {
    width: "100%",
    position: "relative",
  },
  targetLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: Q.color.ink,
    zIndex: 2,
    opacity: 0.8,
  },
  columnsRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: Q.space[2],
  },
  colContainer: {
    flex: 1,
    height: "100%",
    justifyContent: "flex-end",
    alignItems: "center",
  },
  track: {
    width: "100%",
    maxWidth: 24,
    height: "100%",
    backgroundColor: Q.color.line,
    borderRadius: 2,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  bar: {
    width: "100%",
    borderRadius: 2,
  },
  labelsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: Q.space[2],
    gap: Q.space[2],
  },
  labelCol: {
    flex: 1,
    alignItems: "center",
  },
  dayLabel: {
    fontSize: 12,
    lineHeight: 16,
  },
  dayLabelMute: {
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
  },
  dayLabelToday: {
    fontFamily: Q.font.sansSemiBold,
    color: Q.color.ink,
    fontWeight: "600",
  },
});
