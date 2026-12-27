import React from "react";
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from "react-native";
import { Q } from "@/constants/quiet";

export type HeroStatProps = {
  value: string | number;
  unit?: string;
  sentence?: string;
  isOverBudget?: boolean;
  style?: StyleProp<ViewStyle>;
  valueStyle?: StyleProp<TextStyle>;
  testID?: string;
};

export function HeroStat({
  value,
  unit,
  sentence,
  isOverBudget = false,
  style,
  valueStyle,
  testID,
}: HeroStatProps) {
  const valueColor = isOverBudget ? Q.accent.red : Q.color.ink;

  return (
    <View style={[styles.container, style]} testID={testID}>
      <View style={styles.valueRow}>
        <Text
          style={[styles.numeralHero, { color: valueColor }, valueStyle]}
          accessibilityRole="text"
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {value}
        </Text>
        {unit ? <Text style={styles.unit}>{unit}</Text> : null}
      </View>
      {sentence ? (
        <Text style={styles.sentence} numberOfLines={2}>
          {sentence}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: Q.space[4],
  },
  valueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: Q.space[2],
  },
  numeralHero: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 48,
    lineHeight: 52,
    letterSpacing: -1.5,
    fontVariant: ["tabular-nums"],
  },
  unit: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: Q.color.mute,
  },
  sentence: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
    marginTop: Q.space[1],
  },
});
