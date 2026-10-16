import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { Q } from "@/constants/quiet";

export type ChartDataPoint = {
  date: string;
  value: number;
  label?: string;
};

export type DetailChartProps = {
  title: string;
  subtitle?: string;
  moduleAccent: string;
  unit: string;
  points: ChartDataPoint[];
  targetValue?: number;
  onBack: () => void;
};

export function DetailChartView({
  title,
  subtitle,
  moduleAccent,
  unit,
  points,
  targetValue,
  onBack,
}: DetailChartProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(
    points.length > 0 ? points.length - 1 : null,
  );

  const selectedPoint =
    selectedIndex !== null && points[selectedIndex] ? points[selectedIndex] : null;

  // Compute scale
  const values = points.map((p) => p.value);
  if (targetValue !== undefined) values.push(targetValue);
  const minVal = values.length > 0 ? Math.min(...values) : 0;
  const maxVal = values.length > 0 ? Math.max(...values) : 100;
  const range = maxVal - minVal || 1;

  const chartHeight = 200;
  const chartWidth = 320;

  const getY = (val: number) => {
    return chartHeight - ((val - minVal) / range) * (chartHeight - 40) - 20;
  };

  const getX = (index: number) => {
    if (points.length <= 1) return chartWidth / 2;
    return (index / (points.length - 1)) * (chartWidth - 40) + 20;
  };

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

      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

      {/* Selected point readout */}
      <View style={styles.readoutBox}>
        {selectedPoint ? (
          <View style={styles.readoutRow}>
            <Text style={styles.readoutDate}>{selectedPoint.date}</Text>
            <Text style={[styles.readoutValue, { color: moduleAccent }]}>
              {selectedPoint.value} {unit}
            </Text>
          </View>
        ) : (
          <Text style={styles.readoutEmpty}>Tap any point to read</Text>
        )}
      </View>

      {/* Chart Canvas */}
      <View style={[styles.canvas, { height: chartHeight }]}>
        {/* Hairline gridlines */}
        <View style={[styles.gridline, { top: getY(maxVal) }]} />
        <View style={[styles.gridline, { top: getY((maxVal + minVal) / 2) }]} />
        <View style={[styles.gridline, { top: getY(minVal) }]} />

        {/* Target tick line if specified */}
        {targetValue !== undefined ? (
          <View
            style={[
              styles.targetLine,
              { top: getY(targetValue) },
            ]}
          >
            <Text style={styles.targetLabel}>Target: {targetValue} {unit}</Text>
          </View>
        ) : null}

        {/* Data points & single-hue connections */}
        {points.map((pt, i) => {
          const x = getX(i);
          const y = getY(pt.value);
          const isSelected = selectedIndex === i;

          return (
            <Pressable
              key={`${pt.date}-${i}`}
              accessibilityRole="button"
              accessibilityLabel={`${pt.date}: ${pt.value} ${unit}`}
              onPress={() => setSelectedIndex(i)}
              hitSlop={12}
              style={[
                styles.pointWrapper,
                { left: x - 12, top: y - 12 },
              ]}
            >
              <View
                style={[
                  styles.pointDot,
                  {
                    borderColor: moduleAccent,
                    backgroundColor: isSelected ? moduleAccent : Q.color.bg,
                  },
                ]}
              />
            </Pressable>
          );
        })}
      </View>

      {/* X-axis labels */}
      {points.length > 0 ? (
        <View style={styles.axisRow}>
          <Text style={styles.axisLabel}>{points[0].date}</Text>
          {points.length > 2 ? (
            <Text style={styles.axisLabel}>
              {points[Math.floor(points.length / 2)].date}
            </Text>
          ) : null}
          <Text style={styles.axisLabel}>{points[points.length - 1].date}</Text>
        </View>
      ) : null}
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
  subtitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 4,
    marginBottom: 20,
  },
  readoutBox: {
    minHeight: 36,
    justifyContent: "center",
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    paddingBottom: 8,
  },
  readoutRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  readoutDate: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  readoutValue: {
    fontFamily: Q.font.displayMedium,
    fontSize: 18,
    fontWeight: "600",
  },
  readoutEmpty: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  canvas: {
    width: "100%",
    position: "relative",
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
  },
  gridline: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: Q.color.line,
  },
  targetLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: Q.color.ink,
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  targetLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
    marginTop: -16,
  },
  pointWrapper: {
    position: "absolute",
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  pointDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
  },
  axisRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
  },
  axisLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
});
