import React from "react";
import {
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft } from "lucide-react-native";
import { Q } from "@/constants/quiet";

export type ModulePageProps = {
  title: string;
  accentColor?: string;
  contextText?: string;
  onContextPress?: () => void;
  showBack?: boolean;
  onBack?: () => void;
  headerRight?: React.ReactNode;
  hero?: React.ReactNode;
  chart?: React.ReactNode;
  children?: React.ReactNode;
  primaryAction?: {
    label: string;
    onPress: () => void;
    loading?: boolean;
    disabled?: boolean;
  };
  secondaryActions?: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

export function ModulePage({
  title,
  accentColor = Q.accent.brass,
  contextText,
  onContextPress,
  showBack,
  onBack,
  headerRight,
  hero,
  chart,
  children,
  primaryAction,
  secondaryActions,
  contentContainerStyle,
  testID,
}: ModulePageProps) {
  const insets = useSafeAreaInsets();
  const canBack = Boolean(showBack || onBack);
  const handleBack = onBack ?? (() => {});

  return (
    <View style={[styles.root, { paddingTop: Math.max(insets.top, 16) }]} testID={testID}>
      {/* 1. Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          {canBack ? (
            <Pressable
              onPress={handleBack}
              hitSlop={12}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <ChevronLeft size={20} color={Q.color.ink} />
            </Pressable>
          ) : null}
          <Text style={[styles.moduleTitle, { color: accentColor }]}>{title}</Text>
        </View>

        <View style={styles.headerRight}>
          {headerRight}
          {contextText ? (
            <Pressable
              onPress={onContextPress}
              disabled={!onContextPress}
              hitSlop={8}
              accessibilityRole={onContextPress ? "button" : undefined}
            >
              <Text style={styles.contextText}>{contextText}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Scrollable Content */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + (primaryAction ? 80 : 20) },
          contentContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 2. Hero */}
        {hero ? <View style={styles.section}>{hero}</View> : null}

        {/* 3. WeekBars / Chart */}
        {chart ? <View style={styles.section}>{chart}</View> : null}

        {/* 4. Children (e.g. EntryList, sections) */}
        {children}

        {/* Secondary text links */}
        {secondaryActions ? (
          <View style={styles.secondaryContainer}>{secondaryActions}</View>
        ) : null}
      </ScrollView>

      {/* 5. At most one primary ink button (full width, 58 high) */}
      {primaryAction ? (
        <View
          style={[
            styles.bottomBar,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <Pressable
            onPress={primaryAction.onPress}
            disabled={primaryAction.disabled || primaryAction.loading}
            style={({ pressed }) => [
              styles.primaryButton,
              (pressed || primaryAction.loading) && styles.pressed,
              primaryAction.disabled && styles.disabledButton,
            ]}
            accessibilityRole="button"
            accessibilityLabel={primaryAction.label}
          >
            <Text style={styles.primaryButtonText}>{primaryAction.label}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  header: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Q.space[4],
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: Q.space[2],
  },
  backButton: {
    padding: 4,
    marginLeft: -4,
  },
  moduleTitle: {
    fontFamily: Q.font.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: Q.space[3],
  },
  contextText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Q.space[4],
  },
  section: {
    marginBottom: Q.space[4],
  },
  secondaryContainer: {
    alignItems: "center",
    paddingVertical: Q.space[4],
    gap: Q.space[3],
  },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Q.color.bg,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    paddingHorizontal: Q.space[4],
    paddingTop: Q.space[3],
  },
  primaryButton: {
    height: 58,
    backgroundColor: Q.color.ink,
    borderRadius: Q.radius.sm,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
  },
  primaryButtonText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    color: Q.color.bg,
    fontWeight: "500",
  },
  disabledButton: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.8,
  },
});
