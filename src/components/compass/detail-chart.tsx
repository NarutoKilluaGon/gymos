import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronLeft } from "lucide-react-native";
import Svg, { Line, Polyline } from "react-native-svg";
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

/** Space for the y-axis labels, and breathing room at the top/bottom. */
const PAD_LEFT = 44;
const PAD_RIGHT = 12;
const PAD_Y = 20;
const CHART_HEIGHT = 200;
/** A comfortable touch target, even though the dot itself is 8 px. */
const POINT_HIT = 44;
/** Fewer points than this and a line would imply a trend that is not there. */
const MIN_POINTS_FOR_LINE = 3;

function formatValue(value: number): string {
  if (Number.isInteger(value)) return String(value);

  return value.toFixed(1);
}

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
  // Points used to be laid out on a fixed 320 pt canvas, so they drifted
  // on wider phones. Measure the canvas and draw in its real width.
  const [width, setWidth] = useState(320);

  const selectedPoint =
    selectedIndex !== null && points[selectedIndex] ? points[selectedIndex] : null;

  const chartWidth = Math.max(width, PAD_LEFT + PAD_RIGHT + 1);
  const plotWidth = chartWidth - PAD_LEFT - PAD_RIGHT;
  const plotHeight = CHART_HEIGHT - PAD_Y * 2;

  const values = points.map((p) => p.value);
  if (targetValue !== undefined) values.push(targetValue);

  const rawMin = values.length > 0 ? Math.min(...values) : 0;
  const rawMax = values.length > 0 ? Math.max(...values) : 100;
  // A flat series would divide by zero; give it a small band instead.
  const spread = rawMax - rawMin;
  const pad =
    spread === 0 ? Math.max(Math.abs(rawMax) * 0.05, 1) : spread * 0.08;
  const minVal = rawMin - pad;
  const maxVal = rawMax + pad;
  const range = maxVal - minVal || 1;
  const midVal = (maxVal + minVal) / 2;

  const getY = (value: number) =>
    PAD_Y + (1 - (value - minVal) / range) * plotHeight;

  const getX = (index: number) => {
    if (points.length <= 1) return PAD_LEFT + plotWidth / 2;

    return PAD_LEFT + (index / (points.length - 1)) * plotWidth;
  };

  const showLine = points.length >= MIN_POINTS_FOR_LINE;
  const polyline = showLine
    ? points.map((p, i) => `${getX(i)},${getY(p.value)}`).join(" ")
    : "";

  const insufficientCopy =
    points.length === 1
      ? "One reading so far. Log more to see a trend."
      : points.length === 2
        ? "Two readings. A trend line needs at least three."
        : null;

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

      {points.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            No data in this period yet. Log an entry to start this chart.
          </Text>
        </View>
      ) : (
        <>
          {/* Selected point readout */}
          <View style={styles.readoutBox}>
            {selectedPoint ? (
              <View style={styles.readoutRow}>
                <Text style={styles.readoutDate}>{selectedPoint.date}</Text>
                <Text style={[styles.readoutValue, { color: moduleAccent }]}>
                  {formatValue(selectedPoint.value)} {unit}
                </Text>
              </View>
            ) : (
              <Text style={styles.readoutEmpty}>Tap any point to read</Text>
            )}
          </View>

          {/* Chart Canvas */}
          <View
            style={[styles.canvas, { height: CHART_HEIGHT }]}
            onLayout={(event) => {
              const next = Math.round(event.nativeEvent.layout.width);
              if (next > 0 && next !== width) setWidth(next);
            }}
          >
            <Svg width={chartWidth} height={CHART_HEIGHT}>
              {/* Hairline gridlines */}
              <Line
                x1={PAD_LEFT}
                y1={getY(maxVal)}
                x2={chartWidth - PAD_RIGHT}
                y2={getY(maxVal)}
                stroke={Q.color.line}
                strokeWidth={1}
              />
              <Line
                x1={PAD_LEFT}
                y1={getY(midVal)}
                x2={chartWidth - PAD_RIGHT}
                y2={getY(midVal)}
                stroke={Q.color.line}
                strokeWidth={1}
              />
              <Line
                x1={PAD_LEFT}
                y1={getY(minVal)}
                x2={chartWidth - PAD_RIGHT}
                y2={getY(minVal)}
                stroke={Q.color.line}
                strokeWidth={1}
              />

              {/* Target line */}
              {targetValue !== undefined ? (
                <Line
                  x1={PAD_LEFT}
                  y1={getY(targetValue)}
                  x2={chartWidth - PAD_RIGHT}
                  y2={getY(targetValue)}
                  stroke={Q.color.ink}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                />
              ) : null}

              {/* One accent per chart, and only with enough points. */}
              {showLine ? (
                <Polyline
                  points={polyline}
                  fill="none"
                  stroke={moduleAccent}
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null}
            </Svg>

            {/* y-axis values */}
            <Text style={[styles.axisY, { top: getY(maxVal) - 7 }]}>
              {formatValue(Math.round(maxVal * 10) / 10)}
            </Text>
            <Text style={[styles.axisY, { top: getY(midVal) - 7 }]}>
              {formatValue(Math.round(midVal * 10) / 10)}
            </Text>
            <Text style={[styles.axisY, { top: getY(minVal) - 7 }]}>
              {formatValue(Math.round(minVal * 10) / 10)}
            </Text>

            {/* Target label */}
            {targetValue !== undefined ? (
              <Text
                style={[
                  styles.targetLabel,
                  { top: getY(targetValue) - 16, right: PAD_RIGHT },
                ]}
              >
                Target {formatValue(targetValue)} {unit}
              </Text>
            ) : null}

            {/* Data points. The dot stays small; the hit area does not. */}
            {points.map((pt, i) => {
              const x = getX(i);
              const y = getY(pt.value);
              const isSelected = selectedIndex === i;

              return (
                <Pressable
                  key={`${pt.date}-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${pt.date}: ${pt.value} ${unit}`}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelectedIndex(i)}
                  style={[
                    styles.pointWrapper,
                    {
                      left: x - POINT_HIT / 2,
                      top: Math.min(
                        Math.max(y - POINT_HIT / 2, 0),
                        CHART_HEIGHT - POINT_HIT,
                      ),
                    },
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
          <View style={styles.axisRow}>
            <Text style={styles.axisLabel}>{points[0].date}</Text>
            {points.length > 2 ? (
              <Text style={styles.axisLabel}>
                {points[Math.floor(points.length / 2)].date}
              </Text>
            ) : null}
            <Text style={styles.axisLabel}>{points[points.length - 1].date}</Text>
          </View>

          {insufficientCopy ? (
            <Text style={styles.note}>{insufficientCopy}</Text>
          ) : null}
        </>
      )}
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
    fontVariant: ["tabular-nums"],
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
  axisY: {
    position: "absolute",
    left: 0,
    width: PAD_LEFT - 8,
    textAlign: "right",
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
    fontVariant: ["tabular-nums"],
  },
  targetLabel: {
    position: "absolute",
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
  },
  pointWrapper: {
    position: "absolute",
    width: POINT_HIT,
    height: POINT_HIT,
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
    paddingLeft: PAD_LEFT,
    paddingRight: PAD_RIGHT,
  },
  axisLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  note: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 12,
  },
  emptyBox: {
    paddingTop: 40,
    alignItems: "center",
  },
  emptyText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
    textAlign: "center",
  },
});
