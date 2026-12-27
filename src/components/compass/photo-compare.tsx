import React, { useMemo, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { Q } from "@/constants/quiet";
import type { ProgressPhoto } from "@/types/gymos";

export type PhotoTimelineViewProps = {
  photos: ProgressPhoto[];
  onBack: () => void;
};

const POSE_TABS = ["All", "Front", "Side", "Back", "Free"] as const;

export function PhotoTimelineView({ photos, onBack }: PhotoTimelineViewProps) {
  // Exclude workout photos from progress comparison per Master Prompt 3
  const progressPhotos = useMemo(
    () =>
      photos
        .filter((p) => p.kind !== "workout")
        .sort((a, b) => (b.date || "").localeCompare(a.date || "")),
    [photos],
  );

  const [activeTab, setActiveTab] = useState<string>("All");
  const [comparing, setComparing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<[string, string] | null>(null);

  const filteredPhotos = useMemo(() => {
    if (activeTab === "All") return progressPhotos;
    const tabLower = activeTab.toLowerCase();
    return progressPhotos.filter((p) => {
      const poseStr = (p.pose || p.kind || "").toLowerCase();
      if (tabLower === "free") return poseStr === "free" || poseStr === "custom";
      return poseStr.includes(tabLower);
    });
  }, [progressPhotos, activeTab]);

  // Handle entering compare mode
  const handleStartCompare = () => {
    if (filteredPhotos.length < 2) return;
    // Default: first (oldest) and latest of the same pose / filtered set
    const latest = filteredPhotos[0];
    const oldest = filteredPhotos[filteredPhotos.length - 1];
    setSelectedIds([oldest.id, latest.id]);
    setComparing(true);
  };

  const photoA = useMemo(
    () => progressPhotos.find((p) => p.id === selectedIds?.[0]) || progressPhotos[0],
    [progressPhotos, selectedIds],
  );
  const photoB = useMemo(
    () => progressPhotos.find((p) => p.id === selectedIds?.[1]) || progressPhotos[1],
    [progressPhotos, selectedIds],
  );

  const elapsedText = useMemo(() => {
    if (!photoA || !photoB) return "";
    const dateA = new Date(photoA.date || photoA.timestamp).getTime();
    const dateB = new Date(photoB.date || photoB.timestamp).getTime();
    const days = Math.abs(Math.round((dateB - dateA) / 86_400_000));
    const weeks = Math.round(days / 7);
    if (weeks >= 2) return `${weeks} weeks apart`;
    return `${days} days apart`;
  }, [photoA, photoB]);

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

        {progressPhotos.length >= 2 && !comparing ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Compare photos"
            onPress={handleStartCompare}
            hitSlop={8}
          >
            <Text style={styles.actionLink}>Compare</Text>
          </Pressable>
        ) : null}

        {comparing ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Exit compare"
            onPress={() => setComparing(false)}
            hitSlop={8}
          >
            <Text style={styles.actionLink}>Timeline</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.title}>Progress photos</Text>

      {/* Compare View */}
      {comparing && photoA && photoB ? (
        <View style={styles.compareContainer}>
          <Text style={styles.elapsedLabel}>{elapsedText}</Text>
          <View style={styles.compareRow}>
            {/* Photo A (Older) */}
            <View style={styles.compareCard}>
              <Image source={{ uri: photoA.uri }} style={styles.compareImage} resizeMode="cover" />
              <Text style={styles.photoDate}>{photoA.date}</Text>
              <Text style={styles.photoPose}>{photoA.pose || photoA.kind || "Progress"}</Text>
            </View>

            {/* Photo B (Newer) */}
            <View style={styles.compareCard}>
              <Image source={{ uri: photoB.uri }} style={styles.compareImage} resizeMode="cover" />
              <Text style={styles.photoDate}>{photoB.date}</Text>
              <Text style={styles.photoPose}>{photoB.pose || photoB.kind || "Progress"}</Text>
            </View>
          </View>
        </View>
      ) : (
        <>
          {/* Pose Filter Tabs */}
          <View style={styles.tabRow}>
            {POSE_TABS.map((tab) => {
              const isSelected = activeTab === tab;
              return (
                <Pressable
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityLabel={tab}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setActiveTab(tab)}
                  hitSlop={8}
                  style={styles.tabItem}
                >
                  <Text style={[styles.tabText, isSelected && styles.tabTextSelected]}>
                    {tab}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Photos Grid */}
          {filteredPhotos.length === 0 ? (
            <Text style={styles.emptyText}>No photos found for this pose.</Text>
          ) : (
            <View style={styles.grid}>
              {filteredPhotos.map((photo) => (
                <View key={photo.id} style={styles.gridItem}>
                  <Image source={{ uri: photo.uri }} style={styles.thumbnail} resizeMode="cover" />
                  <Text style={styles.thumbDate}>{photo.date}</Text>
                  <Text style={styles.thumbPose}>{photo.pose || photo.kind || ""}</Text>
                </View>
              ))}
            </View>
          )}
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
    justifyContent: "space-between",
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
  actionLink: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
  },
  title: {
    fontFamily: Q.font.displayMedium,
    fontSize: 24,
    lineHeight: 28,
    color: Q.color.ink,
    marginBottom: 16,
  },
  tabRow: {
    flexDirection: "row",
    gap: 16,
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    paddingBottom: 8,
  },
  tabItem: {
    paddingVertical: 4,
  },
  tabText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  tabTextSelected: {
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
    fontWeight: "500",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  gridItem: {
    width: "47%",
    marginBottom: 12,
  },
  thumbnail: {
    width: "100%",
    height: 180,
    borderRadius: 8,
    backgroundColor: Q.color.surface,
  },
  thumbDate: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.ink,
    marginTop: 6,
  },
  thumbPose: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
    textTransform: "capitalize",
  },
  compareContainer: {
    marginTop: 12,
  },
  elapsedLabel: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.accent.brass,
    textAlign: "center",
    marginBottom: 16,
  },
  compareRow: {
    flexDirection: "row",
    gap: 12,
  },
  compareCard: {
    flex: 1,
  },
  compareImage: {
    width: "100%",
    height: 260,
    borderRadius: 8,
    backgroundColor: Q.color.surface,
  },
  photoDate: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.ink,
    marginTop: 6,
  },
  photoPose: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
    textTransform: "capitalize",
  },
  emptyText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    marginTop: 24,
  },
});
