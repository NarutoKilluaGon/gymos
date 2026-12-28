import React from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { JournalTimeline } from "@/components/journal/journal-timeline";
import { MoodCheckInCard } from "@/components/journal/mood-checkin-card";
import { Q } from "@/constants/quiet";

export default function JournalScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <MoodCheckInCard />
      <JournalTimeline onClose={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
});
