import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Q } from "@/constants/quiet";
import {
  markTourSeen,
  peekAccountMeta,
  type TourTabKey,
} from "@/storage/repositories/account";

const TOUR_COPY: Record<TourTabKey, { title: string; body: string }> = {
  app: {
    title: "Welcome to GymOS",
    body: "Everything stays private on your device. Tap any tab to explore — you can undo or adjust anything later.",
  },
  home: {
    title: "Your daily hub",
    body: "Check your streak, energy, steps, water (with undo), and North Star in one calm screen.",
  },
  forge: {
    title: "Forge training",
    body: "Log sets cleanly, tap a set number for warm-ups, hold to remove, and run dated focus blocks under Plan.",
  },
  nourish: {
    title: "Nourish logging",
    body: "Describe meals naturally or enter macros manually — outliers are caught automatically, and Me tracks adaptive maintenance.",
  },
  compass: {
    title: "Compass insights",
    body: "20 deterministic local rules watch consistency, sleep vs strength, plan churn, and hydration trends — zero ML or cloud.",
  },
  hub: {
    title: "Hub & sections",
    body: "Open Water, Cardio, Body, Photos, Guides, Journal, units, reminders, and local backups anytime.",
  },
};

export function TabTourBanner({
  tab,
  accentColor,
}: {
  tab: TourTabKey;
  accentColor: string;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let mounted = true;
    void peekAccountMeta()
      .then((meta) => {
        // Only show on configured accounts that haven't dismissed this tab's tour yet
        if (mounted && meta && !meta.seenTours?.[tab]) {
          setVisible(true);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [tab]);

  if (!visible) return null;

  const copy = TOUR_COPY[tab];

  const dismiss = async () => {
    setVisible(false);
    await markTourSeen(tab).catch(() => {});
  };

  return (
    <View style={[styles.banner, { borderLeftColor: accentColor }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{copy.title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${tab} guide`}
          onPress={() => void dismiss()}
          hitSlop={10}
        >
          <Text style={[styles.dismiss, { color: accentColor }]}>Got it</Text>
        </Pressable>
      </View>
      <Text style={styles.body}>{copy.body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderLeftWidth: 2,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderTopColor: Q.color.line,
    borderBottomColor: Q.color.line,
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 4,
    marginBottom: 12,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.ink,
  },
  dismiss: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
  },
  body: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 4,
    lineHeight: 18,
  },
});
