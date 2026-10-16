import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { Q } from "@/constants/quiet";
import type { WorkoutSession } from "@/types/gymos";
import { fromKg, round1, sessionVolumeKg, type WeightUnit } from "@/services/forge/load";
import { durationMs } from "@/services/forge/timing";
import { formatDuration, formatWeight } from "@/utils/format";
import { getProgressPhotos, deleteProgressPhoto } from "@/storage/repositories/progress-photos";

export type SessionDetailViewProps = {
  session: WorkoutSession;
  allSessions?: readonly WorkoutSession[];
  unit: WeightUnit;
  onBack: () => void;
  onRepeatWorkout?: (session: WorkoutSession) => void;
  onEditSession?: (session: WorkoutSession) => void;
  onDeleteSession?: (session: WorkoutSession) => void;
};

export function SessionDetailView({
  session,
  allSessions = [],
  unit,
  onBack,
  onRepeatWorkout,
  onEditSession,
  onDeleteSession,
}: SessionDetailViewProps) {
  const [photoUri, setPhotoUri] = useState<string | null>(
    (session as any).photoUri ?? null,
  );
  const [photoId, setPhotoId] = useState<string | null>(null);

  // Check for attached workout photo from progress photos
  useEffect(() => {
    let cancelled = false;
    getProgressPhotos()
      .then((photos) => {
        if (cancelled) return;
        const matched = photos.find((p) => p.sessionId === session.id);
        if (matched) {
          setPhotoUri(matched.uri);
          setPhotoId(matched.id);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session.id]);

  // Format date and time
  const dateFormatted = useMemo(() => {
    const d = new Date(session.startedAt);
    return d.toLocaleDateString(undefined, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  }, [session.startedAt]);

  // Stats
  const duration = useMemo(() => {
    const ms = session.durationMs ?? durationMs(session, 0);
    return ms > 0 ? formatDuration(ms) : session.backdated ? "Logged" : "0m";
  }, [session]);

  const volumeVal = useMemo(() => {
    const kg = sessionVolumeKg(session);
    return formatWeight(fromKg(kg, unit), unit);
  }, [session, unit]);

  const totalSets = useMemo(() => {
    return session.exercises.reduce(
      (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
      0,
    );
  }, [session]);

  const prCount = useMemo(() => {
    return session.prs?.length ?? 0;
  }, [session]);

  // Volume comparison line: "Volume +6% vs your previous Push"
  const compareText = useMemo(() => {
    if (!allSessions || allSessions.length === 0) return null;
    const sName = session.name.trim().toLowerCase();
    const thisTime = new Date(session.startedAt).getTime();

    // Find latest previous completed session with matching name
    const prevSession = allSessions
      .filter(
        (s) =>
          s.id !== session.id &&
          s.endedAt &&
          s.name.trim().toLowerCase() === sName &&
          new Date(s.startedAt).getTime() < thisTime,
      )
      .sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
      )[0];

    if (!prevSession) return null;

    const thisVol = sessionVolumeKg(session);
    const prevVol = sessionVolumeKg(prevSession);
    if (prevVol <= 0) return null;

    const diffPct = Math.round(((thisVol - prevVol) / prevVol) * 100);
    const sign = diffPct >= 0 ? `+${diffPct}%` : `${diffPct}%`;
    return `Volume ${sign} vs your previous ${session.name}`;
  }, [session, allSessions]);

  const handleRemovePhoto = async () => {
    if (photoId) {
      await deleteProgressPhoto(photoId).catch(() => {});
    }
    setPhotoUri(null);
    setPhotoId(null);
  };

  const handleDelete = () => {
    Alert.alert(
      "Delete workout",
      `Are you sure you want to delete ${session.name}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            if (onDeleteSession) onDeleteSession(session);
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={22} color={Q.color.ink} strokeWidth={2} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {session.name}
        </Text>
        <Text style={styles.moduleName}>Forge</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Title and Date */}
        <View style={styles.titleSection}>
          <Text style={styles.sessionTitle}>{session.name}</Text>
          <Text style={styles.sessionDate}>{dateFormatted}</Text>
        </View>

        {/* Stats Row */}
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{duration}</Text>
            <Text style={styles.statLabel}>Duration</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{volumeVal}</Text>
            <Text style={styles.statLabel}>Volume</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{totalSets}</Text>
            <Text style={styles.statLabel}>Sets</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{prCount}</Text>
            <Text style={styles.statLabel}>PRs</Text>
          </View>
        </View>

        {/* Attached Photo (Batch B workout photo) */}
        {photoUri ? (
          <View style={styles.photoContainer}>
            <Image
              source={{ uri: photoUri }}
              style={styles.workoutPhoto}
              resizeMode="cover"
            />
            <Pressable
              onPress={handleRemovePhoto}
              hitSlop={8}
              style={styles.removePhotoBtn}
              accessibilityRole="button"
              accessibilityLabel="Remove photo"
            >
              <Text style={styles.removePhotoText}>Remove photo</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Comparison Line */}
        {compareText ? (
          <View style={styles.compareBox}>
            <Text style={styles.compareText}>{compareText}</Text>
          </View>
        ) : null}

        {/* Exercises as Hairline Sections */}
        <View style={styles.exercisesSection}>
          {session.exercises.map((ex, exIdx) => {
            return (
              <View key={ex.id || `ex-${exIdx}`} style={styles.exerciseBlock}>
                <View style={styles.exerciseHeader}>
                  <Text style={styles.exerciseName}>{ex.name}</Text>
                  {ex.note ? (
                    <Text style={styles.exerciseNote}>{ex.note}</Text>
                  ) : null}
                </View>

                <View style={styles.setsList}>
                  {ex.sets.map((st, stIdx) => {
                    const isPr = session.prs?.some(
                      (p) =>
                        p.exerciseId === ex.exerciseId &&
                        p.weight === st.weight &&
                        p.reps === st.reps,
                    );
                    const weightFormatted =
                      typeof st.weight === "number" && st.weight > 0
                        ? `${round1(fromKg(st.weight, unit))} ${unit}`
                        : "bodyweight";

                    return (
                      <View key={st.id || `st-${stIdx}`} style={styles.setRow}>
                        <View style={styles.setLeft}>
                          <Text
                            style={[
                              styles.setIndex,
                              st.warmup && styles.mutedText,
                            ]}
                          >
                            {stIdx + 1}
                          </Text>
                          {isPr ? <View style={styles.emberDot} /> : null}
                          <Text
                            style={[
                              styles.setText,
                              st.warmup && styles.mutedText,
                            ]}
                          >
                            {st.reps} × {weightFormatted}
                          </Text>
                        </View>

                        <View style={styles.setRight}>
                          {st.warmup ? (
                            <Text style={styles.badgeText}>warm-up</Text>
                          ) : null}
                          {st.toFailure ? (
                            <Text style={styles.badgeText}>to failure</Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>

        {/* Notes (if any) */}
        {session.notes ? (
          <View style={styles.notesSection}>
            <Text style={styles.notesLabel}>Notes</Text>
            <Text style={styles.notesText}>{session.notes}</Text>
          </View>
        ) : null}

        {/* Actions as Quiet Text Links */}
        <View style={styles.actionsSection}>
          {onRepeatWorkout ? (
            <Pressable
              onPress={() => onRepeatWorkout(session)}
              style={styles.actionLink}
              accessibilityRole="button"
              accessibilityLabel="Repeat this workout"
            >
              <Text style={styles.repeatLinkText}>Repeat this workout</Text>
            </Pressable>
          ) : null}

          {onEditSession ? (
            <Pressable
              onPress={() => onEditSession(session)}
              style={styles.actionLink}
              accessibilityRole="button"
              accessibilityLabel="Edit workout"
            >
              <Text style={styles.actionLinkText}>Edit</Text>
            </Pressable>
          ) : null}

          {onDeleteSession ? (
            <Pressable
              onPress={handleDelete}
              style={styles.actionLink}
              accessibilityRole="button"
              accessibilityLabel="Delete workout"
            >
              <Text style={styles.deleteLinkText}>Delete</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  backButton: {
    padding: 4,
    marginRight: 12,
  },
  headerTitle: {
    flex: 1,
    fontFamily: Q.font.displaySemiBold,
    fontSize: 20,
    color: Q.color.ink,
  },
  moduleName: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.accent.ember,
    fontWeight: "600",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 48,
  },
  titleSection: {
    marginBottom: 20,
  },
  sessionTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 24,
    color: Q.color.ink,
    letterSpacing: -0.5,
  },
  sessionDate: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    marginTop: 4,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 18,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
    marginBottom: 20,
  },
  statBox: {
    flex: 1,
    alignItems: "center",
  },
  statNumber: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 18,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  statLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 4,
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: Q.color.line,
  },
  photoContainer: {
    marginBottom: 24,
    borderRadius: 14,
    overflow: "hidden",
  },
  workoutPhoto: {
    width: "100%",
    height: 240,
    borderRadius: 14,
  },
  removePhotoBtn: {
    marginTop: 8,
    alignSelf: "flex-start",
  },
  removePhotoText: {
    fontSize: 13,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
  },
  compareBox: {
    marginBottom: 24,
  },
  compareText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
  },
  exercisesSection: {
    marginBottom: 32,
  },
  exerciseBlock: {
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    paddingVertical: 18,
  },
  exerciseHeader: {
    marginBottom: 12,
  },
  exerciseName: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    color: Q.color.ink,
  },
  exerciseNote: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 2,
  },
  setsList: {
    gap: 8,
  },
  setRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  setLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  setIndex: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.ink,
    width: 18,
  },
  emberDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Q.accent.ember,
  },
  setText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.ink,
  },
  setRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  badgeText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  mutedText: {
    color: Q.color.mute,
  },
  notesSection: {
    marginBottom: 32,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    paddingBottom: 16,
  },
  notesLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginBottom: 6,
  },
  notesText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.ink,
    lineHeight: 20,
  },
  actionsSection: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
    paddingTop: 8,
  },
  actionLink: {
    paddingVertical: 6,
  },
  repeatLinkText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.accent.ember,
  },
  actionLinkText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.mute,
  },
  deleteLinkText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.mute,
  },
});
