import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ChevronDown, ChevronUp } from "lucide-react-native";

import { ModulePage } from "@/components/ds/module-page";
import { Q } from "@/constants/quiet";
import { GUIDE_BRIEFS, type GuideCategory } from "@/data/guides";

const CATEGORIES: readonly { id: "all" | GuideCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "training", label: "Training" },
  { id: "nutrition", label: "Nutrition" },
  { id: "recovery", label: "Recovery" },
  { id: "tracking", label: "Tracking" },
];

export default function GuidesScreen() {
  const router = useRouter();
  const [category, setCategory] = useState<"all" | GuideCategory>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const visible =
    category === "all"
      ? GUIDE_BRIEFS
      : GUIDE_BRIEFS.filter((g) => g.category === category);

  return (
    <ModulePage
      title="Guides"
      accentColor={Q.accent.brass}
      onBack={() => router.back()}
    >
      <Text style={styles.intro}>
        Offline 30-second briefs backed by peer-reviewed sports & nutrition literature.
      </Text>

      <View style={styles.tabs}>
        {CATEGORIES.map((cat) => {
          const active = cat.id === category;
          return (
            <Pressable
              key={cat.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setCategory(cat.id)}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {cat.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.list}>
        {visible.map((guide) => {
          const open = expandedId === guide.id;
          return (
            <View key={guide.id} style={styles.card}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setExpandedId(open ? null : guide.id)}
                style={styles.cardHeader}
              >
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={styles.title}>{guide.title}</Text>
                  <Text style={styles.meta}>
                    {`${guide.category} · ${guide.readTimeSec} sec read`}
                  </Text>
                </View>
                {open ? (
                  <ChevronUp size={18} color={Q.color.mute} />
                ) : (
                  <ChevronDown size={18} color={Q.color.mute} />
                )}
              </Pressable>

              <Text style={styles.rule}>{guide.oneLineRule}</Text>

              {open ? (
                <View style={styles.body}>
                  {guide.bullets.map((b, idx) => (
                    <Text key={idx} style={styles.bullet}>
                      {`• ${b}`}
                    </Text>
                  ))}

                  <View style={styles.refBox}>
                    <Text style={styles.refLabel}>Reference</Text>
                    <Text style={styles.refText}>{guide.reference.citation}</Text>
                    <Pressable
                      accessibilityRole="link"
                      onPress={() => void Linking.openURL(guide.reference.doiOrUrl)}
                    >
                      <Text style={styles.refLink}>{guide.reference.doiOrUrl}</Text>
                    </Pressable>
                  </View>

                  {guide.action ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push(guide.action!.route as never)}
                      style={styles.actionBtn}
                    >
                      <Text style={styles.actionText}>{`${guide.action.label} ›`}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  intro: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    lineHeight: 20,
    marginBottom: 16,
  },
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    paddingBottom: 10,
  },
  tab: { paddingVertical: 4 },
  tabActive: {
    borderBottomWidth: 2,
    borderBottomColor: Q.accent.brass,
  },
  tabText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
  },
  tabTextActive: {
    color: Q.color.ink,
  },
  list: {
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  card: {
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  title: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    color: Q.color.ink,
  },
  meta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    textTransform: "capitalize",
    marginTop: 2,
  },
  rule: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.ink,
    marginTop: 8,
    lineHeight: 20,
  },
  body: {
    marginTop: 12,
    gap: 8,
  },
  bullet: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    lineHeight: 19,
  },
  refBox: {
    marginTop: 8,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: Q.color.lineStrong,
    gap: 4,
  },
  refLabel: {
    fontFamily: Q.font.sansMedium,
    fontSize: 11,
    color: Q.color.mute,
    letterSpacing: 0.4,
  },
  refText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    lineHeight: 17,
  },
  refLink: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.accent.brass,
  },
  actionBtn: {
    marginTop: 6,
    alignSelf: "flex-start",
  },
  actionText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.accent.brass,
  },
});
