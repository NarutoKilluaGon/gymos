import React, { useMemo, useState } from "react";
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ArrowRight, BookOpen, ChevronDown, ChevronUp, ExternalLink, X } from "lucide-react-native";

import { Q } from "@/constants/quiet";
import { GUIDE_BRIEFS, type GuideBrief, type GuideCategory } from "@/data/guides";
import { categoryAccent, GuideVisual } from "@/components/guides/guide-visual";

const CATEGORIES: readonly { id: "all" | GuideCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "training", label: "Training" },
  { id: "nutrition", label: "Nutrition" },
  { id: "recovery", label: "Recovery" },
  { id: "tracking", label: "Tracking" },
];

export function GuidesBrowser({
  initialCategory = "all",
  onNavigate,
}: {
  initialCategory?: "all" | GuideCategory;
  onNavigate: (route: string) => void;
}) {
  const [category, setCategory] = useState<"all" | GuideCategory>(initialCategory);
  const [activeGuide, setActiveGuide] = useState<GuideBrief | null>(null);
  const [refOpen, setRefOpen] = useState(false);

  const visible = useMemo(
    () =>
      category === "all"
        ? GUIDE_BRIEFS
        : GUIDE_BRIEFS.filter((g) => g.category === category),
    [category],
  );

  const nextGuide = useMemo(() => {
    if (!activeGuide) return null;
    const idx = GUIDE_BRIEFS.findIndex((g) => g.id === activeGuide.id);
    return GUIDE_BRIEFS[(idx + 1) % GUIDE_BRIEFS.length] ?? null;
  }, [activeGuide]);

  const openArticle = (guide: GuideBrief) => {
    setRefOpen(false);
    setActiveGuide(guide);
  };

  return (
    <View>
      <Text style={styles.intro}>
        Offline illustrated briefs backed by peer-reviewed sports and nutrition research.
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

      {/* Editorial Card Feed */}
      <View style={styles.feed}>
        {visible.map((guide) => {
          const accent = categoryAccent(guide.category);
          return (
            <Pressable
              key={guide.id}
              accessibilityRole="button"
              accessibilityLabel={`Read guide: ${guide.title}`}
              onPress={() => openArticle(guide)}
              style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
            >
              <GuideVisual guideId={guide.id} category={guide.category} height={100} />
              <View style={styles.cardBody}>
                <View style={styles.metaRow}>
                  <View style={[styles.catDot, { backgroundColor: accent }]} />
                  <Text style={styles.cardMeta}>
                    {`${guide.category} · ${guide.readTimeSec} sec read`}
                  </Text>
                </View>
                <Text style={styles.cardTitle}>{guide.title}</Text>
                <Text style={styles.cardSummary} numberOfLines={2}>
                  {guide.oneLineRule}
                </Text>
                <View style={styles.readFooter}>
                  <Text style={[styles.readLabel, { color: accent }]}>Read card</Text>
                  <ArrowRight size={14} color={accent} />
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      {/* Full-Card Article Reader Modal */}
      <Modal
        visible={activeGuide !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveGuide(null)}
      >
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setActiveGuide(null)} />
          {activeGuide ? (
            <View style={styles.readerSheet}>
              {/* Reader header */}
              <View style={styles.readerHeader}>
                <View style={styles.metaRow}>
                  <BookOpen size={15} color={categoryAccent(activeGuide.category)} />
                  <Text style={styles.readerEyebrow}>
                    {`${activeGuide.category} · ${activeGuide.readTimeSec} sec read`}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close guide"
                  hitSlop={10}
                  onPress={() => setActiveGuide(null)}
                  style={styles.closeBtn}
                >
                  <X size={20} color={Q.color.ink} />
                </Pressable>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.readerContent}
              >
                <Text style={styles.readerTitle}>{activeGuide.title}</Text>

                {/* Highlighted Key Rule Callout */}
                <View
                  style={[
                    styles.callout,
                    { borderLeftColor: categoryAccent(activeGuide.category) },
                  ]}
                >
                  <Text style={styles.calloutLabel}>Key takeaway</Text>
                  <Text style={styles.calloutText}>{activeGuide.oneLineRule}</Text>
                </View>

                {/* Full-width custom SVG visual aid */}
                <GuideVisual
                  guideId={activeGuide.id}
                  category={activeGuide.category}
                  height={132}
                />

                {/* Numbered practical points */}
                <View style={styles.points}>
                  {activeGuide.bullets.map((bullet, idx) => (
                    <View key={idx} style={styles.pointRow}>
                      <View style={styles.pointNum}>
                        <Text style={styles.pointNumText}>{idx + 1}</Text>
                      </View>
                      <Text style={styles.pointText}>{bullet}</Text>
                    </View>
                  ))}
                </View>

                {/* Expandable peer-reviewed citation */}
                <View style={styles.refCard}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setRefOpen((prev) => !prev)}
                    style={styles.refToggle}
                  >
                    <Text style={styles.refHeading}>Study & reference</Text>
                    {refOpen ? (
                      <ChevronUp size={16} color={Q.color.mute} />
                    ) : (
                      <ChevronDown size={16} color={Q.color.mute} />
                    )}
                  </Pressable>
                  {refOpen ? (
                    <View style={styles.refBody}>
                      <Text style={styles.refText}>{activeGuide.reference.citation}</Text>
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => void Linking.openURL(activeGuide.reference.doiOrUrl)}
                        style={styles.refLinkRow}
                      >
                        <ExternalLink size={13} color={Q.accent.brass} />
                        <Text style={styles.refLink}>{activeGuide.reference.doiOrUrl}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>

                {/* Next brief link */}
                {nextGuide ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openArticle(nextGuide)}
                    style={styles.nextCard}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.nextLabel}>Up next</Text>
                      <Text style={styles.nextTitle}>{nextGuide.title}</Text>
                    </View>
                    <ArrowRight size={16} color={Q.color.mute} />
                  </Pressable>
                ) : null}
              </ScrollView>

              {/* Prominent bottom-thumb action CTA */}
              {activeGuide.action ? (
                <View style={styles.readerFooter}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={activeGuide.action.label}
                    onPress={() => {
                      const route = activeGuide.action!.route;
                      setActiveGuide(null);
                      onNavigate(route);
                    }}
                    style={styles.primaryCta}
                  >
                    <Text style={styles.primaryCtaText}>{activeGuide.action.label}</Text>
                    <ArrowRight size={18} color={Q.color.bg} />
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: {
    fontFamily: Q.font.sansRegular,
    fontSize: 15,
    color: Q.color.mute,
    lineHeight: 22,
    marginBottom: 16,
  },
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    marginBottom: 18,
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
  feed: {
    gap: 16,
    paddingBottom: 24,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Q.color.line,
    backgroundColor: Q.color.surface,
    padding: 14,
    gap: 12,
  },
  cardPressed: {
    borderColor: Q.color.lineStrong,
    opacity: 0.9,
  },
  cardBody: {
    gap: 6,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  catDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  cardMeta: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.mute,
    textTransform: "capitalize",
  },
  cardTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 19,
    color: Q.color.ink,
  },
  cardSummary: {
    fontFamily: Q.font.sansRegular,
    fontSize: 15,
    color: Q.color.mute,
    lineHeight: 22,
  },
  readFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  readLabel: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
  },
  modal: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },
  readerSheet: {
    maxHeight: "92%",
    backgroundColor: Q.color.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderTopColor: Q.color.lineStrong,
    overflow: "hidden",
  },
  readerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  readerEyebrow: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
    textTransform: "capitalize",
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  readerContent: {
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 24,
    gap: 18,
  },
  readerTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 26,
    lineHeight: 32,
    color: Q.color.ink,
  },
  callout: {
    borderLeftWidth: 3,
    backgroundColor: Q.color.surface,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  calloutLabel: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.mute,
  },
  calloutText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    lineHeight: 24,
    color: Q.color.ink,
  },
  points: {
    gap: 14,
  },
  pointRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  pointNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  pointNumText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.ink,
  },
  pointText: {
    flex: 1,
    fontFamily: Q.font.sansRegular,
    fontSize: 16,
    lineHeight: 24,
    color: Q.color.ink,
  },
  refCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.color.line,
    backgroundColor: Q.color.surface,
    padding: 14,
  },
  refToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  refHeading: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
  },
  refBody: {
    marginTop: 10,
    gap: 8,
  },
  refText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 19,
    color: Q.color.mute,
  },
  refLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  refLink: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.accent.brass,
    flexShrink: 1,
  },
  nextCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
    paddingVertical: 14,
  },
  nextLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  nextTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.ink,
    marginTop: 2,
  },
  readerFooter: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    backgroundColor: Q.color.bg,
  },
  primaryCta: {
    height: 52,
    borderRadius: 14,
    backgroundColor: Q.color.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryCtaText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    color: Q.color.bg,
  },
});
