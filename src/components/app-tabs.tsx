import {
  TabList,
  TabListProps,
  Tabs,
  TabSlot,
  TabTrigger,
  TabTriggerSlotProps,
} from "expo-router/ui";
import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Q } from "@/constants/quiet";

export type QuietTabConfig = {
  name: "index" | "workouts" | "nutrition" | "compass" | "hub";
  href: "/" | "/workouts" | "/nutrition" | "/compass" | "/hub";
  label: string;
  accent: string;
};

export const QUIET_NAVIGATION_TABS: readonly QuietTabConfig[] = [
  { name: "index", href: "/", label: "Home", accent: Q.color.ink },
  { name: "workouts", href: "/workouts", label: "Forge", accent: Q.accent.ember },
  { name: "nutrition", href: "/nutrition", label: "Nourish", accent: Q.accent.sage },
  { name: "compass", href: "/compass", label: "Compass", accent: Q.accent.brass },
  { name: "hub", href: "/hub", label: "Hub", accent: Q.color.mute },
] as const;

/**
 * Secondary routes pushed from Home / Hub / Compass.
 * In expo-router/ui v57, every route navigated inside <Tabs> must have a
 * corresponding <TabTrigger> registered inside <TabList> or router.push() is
 * silently ignored.
 */
const HIDDEN_TAB_ROUTES: readonly { name: string; href: string }[] = [
  { name: "move", href: "/move" },
  { name: "water", href: "/water" },
  { name: "sleep", href: "/sleep" },
  { name: "body", href: "/body" },
  { name: "photos", href: "/photos" },
  { name: "cardio", href: "/cardio" },
  { name: "journal", href: "/journal" },
  { name: "supplements", href: "/supplements" },
  { name: "guides", href: "/guides" },
];

export default function AppTabs() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === "android" ? 8 : 0);

  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />

      <TabList asChild>
        <CustomTabList bottomInset={bottomInset}>
          {QUIET_NAVIGATION_TABS.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
              <QuietTabTriggerButton
                label={tab.label}
                accent={tab.accent}
              />
            </TabTrigger>
          ))}
          {HIDDEN_TAB_ROUTES.map((route) => (
            <TabTrigger
              key={route.name}
              name={route.name}
              href={route.href as never}
              style={styles.hiddenTrigger}
            >
              <View />
            </TabTrigger>
          ))}
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

function QuietTabTriggerButton({
  label,
  accent,
  isFocused,
  ...props
}: TabTriggerSlotProps & { label: string; accent: string }) {
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [
        styles.tabButton,
        pressed && styles.tabButtonPressed,
      ]}
    >
      <View
        style={[
          styles.dot,
          { backgroundColor: isFocused ? accent : "transparent" },
        ]}
      />
      <Text
        style={[
          styles.tabLabel,
          isFocused ? styles.tabLabelFocused : styles.tabLabelUnfocused,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {label}
      </Text>
    </Pressable>
  );
}

function CustomTabList({
  children,
  bottomInset,
  ...props
}: TabListProps & { bottomInset: number }) {
  return (
    <View
      {...props}
      style={[styles.tabListContainer, { paddingBottom: bottomInset }]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  slot: {
    flex: 1,
  },
  hiddenTrigger: {
    display: "none",
    width: 0,
    height: 0,
  },
  tabListContainer: {
    width: "100%",
    height: 74,
    backgroundColor: Q.color.bg,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    boxSizing: "border-box",
    paddingTop: 8,
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  tabButtonPressed: {
    opacity: 0.7,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    overflow: "hidden",
    marginBottom: 8,
  },
  tabLabel: {
    fontSize: 12,
  },
  tabLabelUnfocused: {
    fontFamily: Q.font.sansMedium,
    fontWeight: "500",
    color: Q.color.mute,
  },
  tabLabelFocused: {
    fontFamily: Q.font.sansMedium,
    fontWeight: "600",
    color: Q.color.ink,
  },
});
