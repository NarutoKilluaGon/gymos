import React, { useCallback, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Camera, Trash2 } from "lucide-react-native";

import { HeroStat } from "@/components/ds/hero-stat";
import { ModulePage } from "@/components/ds/module-page";
import { Q } from "@/constants/quiet";
import { buildSeasonWrap, type SeasonWrapSummary } from "@/services/season-wrap";
import { addMeasurement, getMeasurements } from "@/storage/repositories/measurements";
import { getNorthStar } from "@/storage/repositories/north-star";
import { authenticatePhotoAccess, getPhotoLock } from "@/storage/repositories/photo-lock";
import {
  addProgressPhoto,
  deleteProgressPhoto,
  getProgressPhotos,
} from "@/storage/repositories/progress-photos";
import { getAllSessions } from "@/storage/repositories/workout-sessions";
import type { Measurement, MeasurementType, NorthStar, PhotoKind, ProgressPhoto } from "@/types/gymos";
import { addDaysToKey, getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

type BodyTab = "overview" | "measurements" | "photos";

const BODY_PARTS: readonly {
  id: string;
  label: string;
  kind: PhotoKind;
  measurementType?: MeasurementType;
  unit: "kg" | "in" | "%";
}[] = [
  { id: "front", label: "Front", kind: "front", measurementType: "weight", unit: "kg" },
  { id: "side", label: "Side", kind: "side", measurementType: "weight", unit: "kg" },
  { id: "back", label: "Back", kind: "back", measurementType: "weight", unit: "kg" },
  { id: "waist", label: "Waist", kind: "custom", measurementType: "waist", unit: "in" },
  { id: "biceps", label: "Biceps", kind: "custom", measurementType: "biceps", unit: "in" },
  { id: "chest", label: "Chest", kind: "custom", measurementType: "chest", unit: "in" },
  { id: "thigh", label: "Thigh", kind: "custom", measurementType: "thigh", unit: "in" },
  { id: "bodyFat", label: "Body fat", kind: "custom", measurementType: "bodyFat", unit: "%" },
];

const MEASURE_TYPES: readonly { type: MeasurementType; label: string; unit: "kg" | "in" | "%" }[] = [
  { type: "weight", label: "Weight", unit: "kg" },
  { type: "waist", label: "Waist", unit: "in" },
  { type: "biceps", label: "Biceps", unit: "in" },
  { type: "chest", label: "Chest", unit: "in" },
  { type: "thigh", label: "Thigh", unit: "in" },
  { type: "bodyFat", label: "Body fat", unit: "%" },
];

export default function BodyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab: BodyTab =
    params.tab === "photos" || params.tab === "measurements" ? params.tab : "overview";

  const [tab, setTab] = useState<BodyTab>(initialTab);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [wrap, setWrap] = useState<SeasonWrapSummary | null>(null);
  const [northStar, setNorthStar] = useState<NorthStar | null>(null);
  const [unlocked, setUnlocked] = useState(true);

  // Quick measurement form
  const [mType, setMType] = useState<MeasurementType>("weight");
  const [mInput, setMInput] = useState("");
  const [savingM, setSavingM] = useState(false);

  // Add photo + measurement caption modal
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [selectedPart, setSelectedPart] = useState(BODY_PARTS[0]!);
  const [photoValue, setPhotoValue] = useState("");
  const [photoNote, setPhotoNote] = useState("");
  const [pendingUri, setPendingUri] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const todayKey = getTodayKey();
      const [m, star, allPhotos, sessions, locked] = await Promise.all([
        getMeasurements(),
        getNorthStar(),
        getProgressPhotos(),
        getAllSessions(),
        getPhotoLock().catch(() => false),
      ]);
      const sortedM = [...m].sort((a, b) =>
        (b.date ?? b.timestamp).localeCompare(a.date ?? a.timestamp),
      );
      const sortedP = [...allPhotos].sort((a, b) => b.date.localeCompare(a.date));
      setMeasurements(sortedM);
      setNorthStar(star);
      setPhotos(sortedP);
      setUnlocked(!locked);
      setWrap(
        buildSeasonWrap({
          sessions,
          photos: sortedP,
          fromDate: addDaysToKey(todayKey, -90),
          toDate: todayKey,
          periodLabel: "Last 90 days",
        }),
      );
    } catch {
      setMeasurements([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const latestWeight = measurements.find((m) => m.type === "weight");
  const activeMeasureDef = MEASURE_TYPES.find((t) => t.type === mType) ?? MEASURE_TYPES[0]!;

  const handleSaveMeasurement = async () => {
    const val = Number(mInput.trim());
    if (!Number.isFinite(val) || val <= 0 || val > 400) {
      showToast("Enter a valid positive number");
      return;
    }
    setSavingM(true);
    try {
      await addMeasurement({
        type: mType,
        value: val,
        unit: activeMeasureDef.unit,
      });
      setMInput("");
      await load();
      showToast(`${activeMeasureDef.label} saved`, "success");
    } catch {
      showToast("Couldn't save measurement");
    } finally {
      setSavingM(false);
    }
  };

  const handlePickPhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast("Photo library access needed");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        setPendingUri(result.assets[0].uri);
        setPhotoModalOpen(true);
      }
    } catch {
      showToast("Couldn't open photos");
    }
  };

  const handleSavePhotoWithCaption = async () => {
    if (!pendingUri) return;
    const rawVal = Number(photoValue.trim());
    const hasMeasurement =
      photoValue.trim().length > 0 && Number.isFinite(rawVal) && rawVal > 0 && rawVal <= 400;

    const captionParts: string[] = [];
    if (hasMeasurement && selectedPart.measurementType) {
      captionParts.push(`${selectedPart.label} · ${rawVal} ${selectedPart.unit}`);
    } else {
      captionParts.push(selectedPart.label);
    }
    if (photoNote.trim()) captionParts.push(photoNote.trim());

    try {
      if (hasMeasurement && selectedPart.measurementType) {
        await addMeasurement({
          type: selectedPart.measurementType,
          value: rawVal,
          unit: selectedPart.unit,
        });
      }
      await addProgressPhoto({
        uri: pendingUri,
        kind: selectedPart.kind,
        pose: selectedPart.label,
        note: captionParts.join(" — "),
        date: getTodayKey(),
      });
      setPhotoModalOpen(false);
      setPendingUri(null);
      setPhotoValue("");
      setPhotoNote("");
      await load();
      setTab("photos");
      showToast("Photo & caption saved", "success");
    } catch {
      showToast("Couldn't save photo");
    }
  };

  const handleDeletePhoto = async (id: string) => {
    try {
      await deleteProgressPhoto(id);
      await load();
      showToast("Photo removed");
    } catch {
      showToast("Couldn't remove photo");
    }
  };

  const handleUnlockPhotos = async () => {
    const ok = await authenticatePhotoAccess();
    if (ok) setUnlocked(true);
  };

  return (
    <ModulePage
      title="Body & Photos"
      accentColor={Q.accent.brass}
      onBack={() => router.back()}
    >
      <HeroStat
        value={latestWeight ? String(latestWeight.value) : "—"}
        unit={latestWeight ? latestWeight.unit : "no weight yet"}
        sentence={
          northStar?.title
            ? `North Star: ${northStar.title}`
            : `${photos.length} photo${photos.length === 1 ? "" : "s"} · ${measurements.length} measurement${measurements.length === 1 ? "" : "s"}`
        }
      />

      {/* Unified tab switcher */}
      <View style={styles.tabs}>
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "measurements", label: `Measurements (${measurements.length})` },
            { id: "photos", label: `Photos (${photos.length})` },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setTab(item.id)}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Primary unified action */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add body photo with measurement"
        onPress={() => void handlePickPhoto()}
        style={styles.photoBtn}
      >
        <Camera size={16} color={Q.color.bg} />
        <Text style={styles.photoBtnText}>Add photo with measurement</Text>
      </Pressable>

      {/* Inline measurement logger */}
      {(tab === "overview" || tab === "measurements") ? (
        <View style={styles.measureSection}>
          <View style={styles.chipRow}>
            {MEASURE_TYPES.map((def) => {
              const active = mType === def.type;
              return (
                <Pressable
                  key={def.type}
                  accessibilityRole="button"
                  onPress={() => setMType(def.type)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {def.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.quickAdd}>
            <TextInput
              value={mInput}
              onChangeText={setMInput}
              placeholder={`${activeMeasureDef.label} (${activeMeasureDef.unit})`}
              placeholderTextColor={Q.color.mute}
              keyboardType="decimal-pad"
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              disabled={savingM}
              onPress={() => void handleSaveMeasurement()}
              style={styles.saveBtn}
            >
              <Text style={styles.saveBtnText}>Save</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Measurements list */}
      {(tab === "overview" || tab === "measurements") ? (
        <>
          <Text style={styles.sectionTitle}>Recent measurements</Text>
          {measurements.length === 0 ? (
            <Text style={styles.empty}>No measurements recorded yet.</Text>
          ) : (
            <View style={styles.list}>
              {measurements.slice(0, tab === "overview" ? 5 : 40).map((m) => (
                <View key={m.id} style={styles.row}>
                  <View>
                    <Text style={styles.rowTitle}>{m.type}</Text>
                    <Text style={styles.rowMeta}>{(m.date ?? m.timestamp).slice(0, 10)}</Text>
                  </View>
                  <Text style={styles.rowValue}>
                    {m.value} {m.unit}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      ) : null}

      {/* Photos + captions + comparison */}
      {(tab === "overview" || tab === "photos") ? (
        <>
          <Text style={[styles.sectionTitle, { marginTop: 24 }]}>
            {wrap ? `Photos · ${wrap.workoutCount} workouts, ${wrap.prCount} PRs (90d)` : "Photos"}
          </Text>
          {!unlocked ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleUnlockPhotos()}
              style={styles.unlockBtn}
            >
              <Text style={styles.unlockText}>Unlock private photos</Text>
            </Pressable>
          ) : photos.length === 0 ? (
            <Text style={styles.empty}>
              Upload a photo for any body part and attach its exact measurement as a caption.
            </Text>
          ) : (
            <>
              {wrap?.firstPhoto && wrap?.latestPhoto ? (
                <View style={styles.compareRow}>
                  <View style={styles.compareCard}>
                    <Image source={{ uri: wrap.firstPhoto.uri }} style={styles.compareImage} />
                    <Text style={styles.photoCaption}>
                      {wrap.firstPhoto.note || `Start · ${wrap.firstPhoto.date}`}
                    </Text>
                    <Text style={styles.photoDate}>{wrap.firstPhoto.date}</Text>
                  </View>
                  <View style={styles.compareCard}>
                    <Image source={{ uri: wrap.latestPhoto.uri }} style={styles.compareImage} />
                    <Text style={styles.photoCaption}>
                      {wrap.latestPhoto.note || `Latest · ${wrap.latestPhoto.date}`}
                    </Text>
                    <Text style={styles.photoDate}>{wrap.latestPhoto.date}</Text>
                  </View>
                </View>
              ) : null}

              <View style={styles.grid}>
                {photos.map((photo) => (
                  <View key={photo.id} style={styles.photoCard}>
                    <Image source={{ uri: photo.uri }} style={styles.image} />
                    <View style={styles.photoFooter}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.photoCaption} numberOfLines={2}>
                          {photo.note || photo.pose || photo.kind || "Progress"}
                        </Text>
                        <Text style={styles.photoDate}>{photo.date}</Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Delete photo"
                        hitSlop={8}
                        onPress={() => void handleDeletePhoto(photo.id)}
                      >
                        <Trash2 size={14} color={Q.color.mute} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}
        </>
      ) : null}

      {/* Modal: Attach body part & measurement caption to picked photo */}
      <Modal
        visible={photoModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPhotoModalOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setPhotoModalOpen(false)} />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Caption this photo</Text>
            {pendingUri ? (
              <Image source={{ uri: pendingUri }} style={styles.previewImage} />
            ) : null}

            <Text style={styles.fieldLabel}>Body part / pose</Text>
            <View style={styles.chipRow}>
              {BODY_PARTS.map((part) => {
                const active = selectedPart.id === part.id;
                return (
                  <Pressable
                    key={part.id}
                    accessibilityRole="button"
                    onPress={() => setSelectedPart(part)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {part.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>
              {`${selectedPart.label} measurement (${selectedPart.unit}, optional)`}
            </Text>
            <TextInput
              value={photoValue}
              onChangeText={setPhotoValue}
              placeholder={`e.g. ${selectedPart.unit === "in" ? "15.5" : selectedPart.unit === "%" ? "14" : "68"}`}
              placeholderTextColor={Q.color.mute}
              keyboardType="decimal-pad"
              style={styles.inputFull}
            />

            <Text style={styles.fieldLabel}>Note (optional)</Text>
            <TextInput
              value={photoNote}
              onChangeText={setPhotoNote}
              placeholder="Morning fasted, flexed, post-pump..."
              placeholderTextColor={Q.color.mute}
              style={styles.inputFull}
            />

            <Pressable
              accessibilityRole="button"
              onPress={() => void handleSavePhotoWithCaption()}
              style={styles.photoBtn}
            >
              <Text style={styles.photoBtnText}>Save photo & caption</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: "row",
    gap: 16,
    marginTop: 18,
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
  photoBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 46,
    borderRadius: 14,
    backgroundColor: Q.color.ink,
    marginTop: 16,
  },
  photoBtnText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.bg,
  },
  measureSection: {
    marginTop: 18,
    gap: 10,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  chipActive: {
    borderColor: Q.accent.brass,
  },
  chipText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.mute,
  },
  chipTextActive: {
    color: Q.color.ink,
  },
  quickAdd: {
    flexDirection: "row",
    gap: 10,
  },
  input: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 12,
    paddingHorizontal: 14,
    color: Q.color.ink,
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
  },
  inputFull: {
    height: 44,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 12,
    paddingHorizontal: 14,
    color: Q.color.ink,
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
  },
  saveBtn: {
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
  },
  sectionTitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 22,
    marginBottom: 10,
  },
  empty: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    lineHeight: 20,
  },
  list: {
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  rowTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.ink,
    textTransform: "capitalize",
  },
  rowMeta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 2,
  },
  rowValue: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 15,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  compareRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  compareCard: {
    flex: 1,
    gap: 4,
  },
  compareImage: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 12,
    backgroundColor: Q.color.surface,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  photoCard: {
    width: "47%",
    gap: 6,
  },
  image: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 12,
    backgroundColor: Q.color.surface,
  },
  photoFooter: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  photoCaption: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.ink,
  },
  photoDate: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
  },
  unlockBtn: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.accent.brass,
    alignItems: "center",
    justifyContent: "center",
  },
  unlockText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.accent.brass,
  },
  modal: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },
  sheet: {
    backgroundColor: Q.color.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
    gap: 10,
  },
  sheetTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 19,
    color: Q.color.ink,
  },
  previewImage: {
    width: 84,
    height: 112,
    borderRadius: 10,
    backgroundColor: Q.color.bg,
  },
  fieldLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
});
