import {
  TabList,
  TabListProps,
  Tabs,
  TabSlot,
  TabTrigger,
  TabTriggerSlotProps,
} from "expo-router/ui";
import { useRouter } from "expo-router";
import {
  Activity,
  BookOpen,
  Compass,
  Droplets,
  Footprints,
  Moon,
  Pill,
  User,
  X,
} from "lucide-react-native";
import React, { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Q } from "@/constants/quiet";
import { hapticMedium } from "@/utils/haptics";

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

const QUICK_JUMP_ITEMS = [
  { label: "Journal", route: "/journal", Icon: BookOpen, color: Q.accent.rose },
  { label: "Body & Photos", route: "/body", Icon: User, color: Q.accent.brass },
  { label: "Water", route: "/water", Icon: Droplets, color: Q.accent.cyan },
  { label: "Move", route: "/move", Icon: Footprints, color: Q.accent.periwinkle },
  { label: "Sleep", route: "/sleep", Icon: Moon, color: Q.accent.orchid },
  { label: "Cardio", route: "/cardio", Icon: Activity, color: Q.accent.periwinkle },
  { label: "Supplements", route: "/supplements", Icon: Pill, color: Q.accent.sand },
  { label: "Guides", route: "/guides", Icon: Compass, color: Q.accent.brass },
] as const;

export default function AppTabs() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottomInset = Math.max(insets.bottom, Platform.OS === "android" ? 8 : 0);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);

  const openQuickMenu = () => {
    void hapticMedium();
    setQuickMenuOpen(true);
  };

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
                onHold={tab.name === "hub" ? openQuickMenu : undefined}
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

      {/* Hold-on-Hub Quick Launcher — instant 1-tap access from any tab */}
      <Modal
        visible={quickMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setQuickMenuOpen(false)}
      >
        <View style={styles.quickModal}>
          <Pressable
            style={styles.quickBackdrop}
            onPress={() => setQuickMenuOpen(false)}
          />
          <View style={[styles.quickSheet, { paddingBottom: Math.max(24, bottomInset + 12) }]}>
            <View style={styles.quickHeader}>
              <View>
                <Text style={styles.quickTitle}>Quick jump</Text>
                <Text style={styles.quickSub}>Hold Hub anytime to open</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close quick jump"
                hitSlop={10}
                onPress={() => setQuickMenuOpen(false)}
                style={styles.closeBtn}
              >
                <X size={18} color={Q.color.mute} />
              </Pressable>
            </View>

            <View style={styles.quickGrid}>
              {QUICK_JUMP_ITEMS.map(({ label, route, Icon, color }) => (
                <Pressable
                  key={route}
                  accessibilityRole="button"
                  accessibilityLabel={`Jump to ${label}`}
                  onPress={() => {
                    setQuickMenuOpen(false);
                    router.push(route as never);
                  }}
                  style={({ pressed }) => [
                    styles.quickTile,
                    pressed && styles.quickTilePressed,
                  ]}
                >
                  <Icon size={18} color={color} strokeWidth={1.75} />
                  <Text style={styles.quickTileText} numberOfLines={1}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </Tabs>
  );
}

function QuietTabTriggerButton({
  label,
  accent,
  isFocused,
  onHold,
  ...props
}: TabTriggerSlotProps & {
  label: string;
  accent: string;
  onHold?: () => void;
}) {
  return (
    <Pressable
      {...props}
      delayLongPress={260}
      onLongPress={onHold}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityHint={onHold ? "Hold for quick access to secondary sections" : undefined}
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [
        styles.tabButton,
        pressed && styles.tabButtonPressed,
      ]}
    >
      <Text
        style={[
          styles.tabLabel,
          isFocused ? [styles.tabLabelFocused, { color: accent }] : styles.tabLabelUnfocused,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {label}
      </Text>
      <View
        style={[
          styles.underline,
          { backgroundColor: isFocused ? accent : "transparent" },
        ]}
      />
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
  underline: {
    width: 24,
    height: 2,
    borderRadius: 1,
    marginTop: 5,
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
  quickModal: {
    flex: 1,
    justifyContent: "flex-end",
  },
  quickBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },
  quickSheet: {
    backgroundColor: Q.color.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderTopColor: Q.color.lineStrong,
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 16,
  },
  quickHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  quickTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 19,
    color: Q.color.ink,
  },
  quickSub: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  quickTile: {
    width: "48%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: Q.color.bg,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  quickTilePressed: {
    opacity: 0.75,
    borderColor: Q.color.lineStrong,
  },
  quickTileText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
    flexShrink: 1,
  },
});
