import React, { useCallback, useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { Camera, Pencil, Trash2, X } from "lucide-react-native";

import { HeroStat } from "@/components/ds/hero-stat";
import { ModulePage } from "@/components/ds/module-page";
import { Q } from "@/constants/quiet";
import { buildSeasonWrap, type SeasonWrapSummary } from "@/services/season-wrap";
import {
  addMeasurement,
  deleteMeasurement,
  getMeasurements,
} from "@/storage/repositories/measurements";
import { getNorthStar } from "@/storage/repositories/north-star";
import { authenticatePhotoAccess, getPhotoLock } from "@/storage/repositories/photo-lock";
import {
  addProgressPhoto,
  deleteProgressPhoto,
  getProgressPhotos,
  updateProgressPhoto,
} from "@/storage/repositories/progress-photos";
import { getAllSessions } from "@/storage/repositories/workout-sessions";
import type {
  Measurement,
  MeasurementType,
  NorthStar,
  PhotoKind,
  ProgressPhoto,
} from "@/types/gymos";
import { addDaysToKey, getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

type BodyTab = "gallery" | "measurements";

type BodyPartDef = {
  id: string;
  label: string;
  kind: PhotoKind;
  measurementType?: MeasurementType;
  unit: "kg" | "in" | "%";
};

const BODY_PARTS: readonly BodyPartDef[] = [
  { id: "front", label: "Front", kind: "front", measurementType: "weight", unit: "kg" },
  { id: "side", label: "Side", kind: "side", measurementType: "weight", unit: "kg" },
  { id: "back", label: "Back", kind: "back", measurementType: "weight", unit: "kg" },
  { id: "chest", label: "Chest", kind: "custom", measurementType: "chest", unit: "in" },
  { id: "biceps", label: "Arms", kind: "custom", measurementType: "biceps", unit: "in" },
  { id: "waist", label: "Waist", kind: "custom", measurementType: "waist", unit: "in" },
  { id: "thigh", label: "Legs", kind: "custom", measurementType: "thigh", unit: "in" },
  { id: "bodyFat", label: "Body fat", kind: "custom", measurementType: "bodyFat", unit: "%" },
];

const MEASURE_TYPES: readonly { type: MeasurementType; label: string; unit: "kg" | "in" | "%" }[] = [
  { type: "weight", label: "Weight", unit: "kg" },
  { type: "waist", label: "Waist", unit: "in" },
  { type: "biceps", label: "Arms", unit: "in" },
  { type: "chest", label: "Chest", unit: "in" },
  { type: "thigh", label: "Legs", unit: "in" },
  { type: "bodyFat", label: "Body fat", unit: "%" },
];

function MiniTrendChart({ points }: { points: { date: string; value: number }[] }) {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date)).slice(-12);
  const values = sorted.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(0.5, max - min);
  const width = 300;
  const height = 84;
  const padX = 14;
  const padY = 14;

  const coords = sorted.map((p, idx) => {
    const x = padX + (idx / Math.max(1, sorted.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (p.value - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const d = coords.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(" ");

  return (
    <View style={styles.chartCard}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke={Q.color.line} strokeWidth="1" />
        <Path d={d} fill="none" stroke={Q.accent.brass} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {coords.map((pt, idx) => (
          <Circle key={idx} cx={pt.x} cy={pt.y} r="3" fill={Q.color.ink} />
        ))}
      </Svg>
      <View style={styles.chartMetaRow}>
        <Text style={styles.chartMeta}>{`Min ${min}`}</Text>
        <Text style={styles.chartMeta}>{`Max ${max}`}</Text>
      </View>
    </View>
  );
}

export default function BodyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab: BodyTab = params.tab === "measurements" ? "measurements" : "gallery";

  const [tab, setTab] = useState<BodyTab>(initialTab);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [wrap, setWrap] = useState<SeasonWrapSummary | null>(null);
  const [northStar, setNorthStar] = useState<NorthStar | null>(null);
  const [unlocked, setUnlocked] = useState(true);
  const [partFilter, setPartFilter] = useState<string>("all");

  // Measurement form
  const [mType, setMType] = useState<MeasurementType>("weight");
  const [mInput, setMInput] = useState("");
  const [savingM, setSavingM] = useState(false);

  // Add photo modal (tag required/defaulted, measurement strictly optional)
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedPart, setSelectedPart] = useState<BodyPartDef>(BODY_PARTS[0]!);
  const [photoValue, setPhotoValue] = useState("");
  const [photoNote, setPhotoNote] = useState("");
  const [pendingUri, setPendingUri] = useState<string | null>(null);

  // Full-screen lightbox editor (add/edit optional measurement later on!)
  const [lightboxPhoto, setLightboxPhoto] = useState<ProgressPhoto | null>(null);
  const [editPart, setEditPart] = useState<BodyPartDef>(BODY_PARTS[0]!);
  const [editValue, setEditValue] = useState("");
  const [editNote, setEditNote] = useState("");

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

  const filteredPhotos = useMemo(() => {
    if (partFilter === "all") return photos;
    return photos.filter(
      (p) =>
        (p.pose ?? "").toLowerCase() === partFilter.toLowerCase() ||
        (p.kind ?? "").toLowerCase() === partFilter.toLowerCase(),
    );
  }, [photos, partFilter]);

  const filteredMeasurements = useMemo(
    () => measurements.filter((m) => m.type === mType),
    [measurements, mType],
  );

  const handleSaveMeasurement = async () => {
    const val = Number(mInput.trim());
    if (!Number.isFinite(val) || val <= 0 || val > 400) {
      showToast("Enter a valid positive number");
      return;
    }
    setSavingM(true);
    try {
      await addMeasurement({ type: mType, value: val, unit: activeMeasureDef.unit });
      setMInput("");
      await load();
      showToast(`${activeMeasureDef.label} saved`, "success");
    } catch {
      showToast("Couldn't save measurement");
    } finally {
      setSavingM(false);
    }
  };

  const handleDeleteMeasurement = async (id: string) => {
    try {
      await deleteMeasurement(id);
      await load();
      showToast("Measurement removed");
    } catch {
      showToast("Couldn't remove measurement");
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
        setPhotoValue("");
        setPhotoNote("");
        setAddModalOpen(true);
      }
    } catch {
      showToast("Couldn't open photos");
    }
  };

  const buildCaption = (part: BodyPartDef, rawStr: string, extraNote: string) => {
    const num = Number(rawStr.trim());
    const hasVal = rawStr.trim().length > 0 && Number.isFinite(num) && num > 0 && num <= 400;
    const parts: string[] = [hasVal ? `${part.label} · ${num} ${part.unit}` : part.label];
    if (extraNote.trim()) parts.push(extraNote.trim());
    return { caption: parts.join(" — "), num: hasVal ? num : null };
  };

  const handleSaveNewPhoto = async () => {
    if (!pendingUri) return;
    const { caption, num } = buildCaption(selectedPart, photoValue, photoNote);
    try {
      if (num !== null && selectedPart.measurementType) {
        await addMeasurement({
          type: selectedPart.measurementType,
          value: num,
          unit: selectedPart.unit,
        });
      }
      await addProgressPhoto({
        uri: pendingUri,
        kind: selectedPart.kind,
        pose: selectedPart.label,
        note: caption,
        date: getTodayKey(),
      });
      setAddModalOpen(false);
      setPendingUri(null);
      await load();
      showToast("Added to gallery", "success");
    } catch {
      showToast("Couldn't save photo");
    }
  };

  const openLightbox = (photo: ProgressPhoto) => {
    const matched =
      BODY_PARTS.find((p) => p.label.toLowerCase() === (photo.pose ?? "").toLowerCase()) ??
      BODY_PARTS.find((p) => p.kind === photo.kind) ??
      BODY_PARTS[0]!;
    setEditPart(matched);
    setEditValue("");
    setEditNote(photo.note ?? "");
    setLightboxPhoto(photo);
  };

  const handleSaveLightbox = async () => {
    if (!lightboxPhoto) return;
    const { caption, num } = buildCaption(editPart, editValue, editValue.trim() ? "" : editNote);
    const finalNote = editValue.trim() ? caption : editNote.trim() || editPart.label;
    try {
      if (num !== null && editPart.measurementType) {
        await addMeasurement({
          type: editPart.measurementType,
          value: num,
          unit: editPart.unit,
        });
      }
      await updateProgressPhoto(lightboxPhoto.id, {
        kind: editPart.kind,
        pose: editPart.label,
        note: finalNote,
      });
      setLightboxPhoto(null);
      await load();
      showToast("Photo updated", "success");
    } catch {
      showToast("Couldn't update photo");
    }
  };

  const handleDeletePhoto = async (id: string) => {
    try {
      await deleteProgressPhoto(id);
      setLightboxPhoto(null);
      await load();
      showToast("Photo removed");
    } catch {
      showToast("Couldn't remove photo");
    }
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

      {/* Primary tab switch */}
      <View style={styles.tabs}>
        {(
          [
            { id: "gallery", label: `Gallery (${photos.length})` },
            { id: "measurements", label: `Measurements (${measurements.length})` },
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

      {tab === "gallery" ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add progress photo"
            onPress={() => void handlePickPhoto()}
            style={styles.photoBtn}
          >
            <Camera size={16} color={Q.color.bg} />
            <Text style={styles.photoBtnText}>Add photo</Text>
          </Pressable>

          {/* Body-part filter bar */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterBar}
          >
            <Pressable
              onPress={() => setPartFilter("all")}
              style={[styles.chip, partFilter === "all" && styles.chipActive]}
            >
              <Text style={[styles.chipText, partFilter === "all" && styles.chipTextActive]}>
                All
              </Text>
            </Pressable>
            {BODY_PARTS.map((part) => {
              const active = partFilter === part.label;
              return (
                <Pressable
                  key={part.id}
                  onPress={() => setPartFilter(part.label)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {part.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {!unlocked ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void authenticatePhotoAccess().then((ok) => ok && setUnlocked(true))}
              style={styles.unlockBtn}
            >
              <Text style={styles.unlockText}>Unlock private gallery</Text>
            </Pressable>
          ) : (
            <>
              {wrap && wrap.firstPhoto && wrap.latestPhoto && partFilter === "all" ? (
                <View style={styles.compareBox}>
                  <Text style={styles.sectionEyebrow}>
                    {`90-day comparison · ${wrap.workoutCount} workouts · ${wrap.prCount} PRs`}
                  </Text>
                  <View style={styles.compareRow}>
                    <Pressable style={styles.compareCard} onPress={() => openLightbox(wrap.firstPhoto!)}>
                      <Image source={{ uri: wrap.firstPhoto.uri }} style={styles.compareImg} />
                      <Text style={styles.tileCap} numberOfLines={1}>
                        {wrap.firstPhoto.note || "Start"}
                      </Text>
                      <Text style={styles.tileDate}>{wrap.firstPhoto.date}</Text>
                    </Pressable>
                    <Pressable style={styles.compareCard} onPress={() => openLightbox(wrap.latestPhoto!)}>
                      <Image source={{ uri: wrap.latestPhoto.uri }} style={styles.compareImg} />
                      <Text style={styles.tileCap} numberOfLines={1}>
                        {wrap.latestPhoto.note || "Latest"}
                      </Text>
                      <Text style={styles.tileDate}>{wrap.latestPhoto.date}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}

              {filteredPhotos.length === 0 ? (
                <Text style={styles.empty}>
                  Tag each photo with a body part. Measurements are optional — you can add or edit them later anytime.
                </Text>
              ) : (
                <View style={styles.grid}>
                  {filteredPhotos.map((photo) => (
                    <Pressable
                      key={photo.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Open photo ${photo.pose ?? photo.date}`}
                      onPress={() => openLightbox(photo)}
                      style={styles.tile}
                    >
                      <Image source={{ uri: photo.uri }} style={styles.tileImg} />
                      <View style={styles.tileOverlay}>
                        <Text style={styles.tileCap} numberOfLines={1}>
                          {photo.note || photo.pose || "Tag body part"}
                        </Text>
                        <Text style={styles.tileDate}>{photo.date}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <View style={styles.chipRow}>
            {MEASURE_TYPES.map((def) => {
              const active = mType === def.type;
              return (
                <Pressable
                  key={def.type}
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

          <MiniTrendChart
            points={filteredMeasurements.map((m) => ({
              date: (m.date ?? m.timestamp).slice(0, 10),
              value: m.value,
            }))}
          />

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

          <View style={styles.list}>
            {filteredMeasurements.length === 0 ? (
              <Text style={styles.empty}>{`No ${activeMeasureDef.label.toLowerCase()} logs yet.`}</Text>
            ) : (
              filteredMeasurements.map((m) => (
                <View key={m.id} style={styles.row}>
                  <View>
                    <Text style={styles.rowValue}>{`${m.value} ${m.unit}`}</Text>
                    <Text style={styles.rowMeta}>{(m.date ?? m.timestamp).slice(0, 10)}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Delete measurement"
                    hitSlop={8}
                    onPress={() => void handleDeleteMeasurement(m.id)}
                  >
                    <Trash2 size={15} color={Q.color.mute} />
                  </Pressable>
                </View>
              ))
            )}
          </View>
        </>
      )}

      {/* Upload & Tag Modal (measurement optional) */}
      <Modal
        visible={addModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAddModalOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setAddModalOpen(false)} />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Tag photo</Text>
            {pendingUri ? <Image source={{ uri: pendingUri }} style={styles.previewImg} /> : null}
            <Text style={styles.fieldLabel}>Body part / muscle</Text>
            <View style={styles.chipRow}>
              {BODY_PARTS.map((part) => (
                <Pressable
                  key={part.id}
                  onPress={() => setSelectedPart(part)}
                  style={[styles.chip, selectedPart.id === part.id && styles.chipActive]}
                >
                  <Text style={[styles.chipText, selectedPart.id === part.id && styles.chipTextActive]}>
                    {part.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.fieldLabel}>
              {`Measurement (${selectedPart.unit}) — optional, add later anytime`}
            </Text>
            <TextInput
              value={photoValue}
              onChangeText={setPhotoValue}
              placeholder="Skip or enter value"
              placeholderTextColor={Q.color.mute}
              keyboardType="decimal-pad"
              style={styles.inputFull}
            />
            <TextInput
              value={photoNote}
              onChangeText={setPhotoNote}
              placeholder="Caption note (optional)"
              placeholderTextColor={Q.color.mute}
              style={styles.inputFull}
            />
            <Pressable style={styles.photoBtn} onPress={() => void handleSaveNewPhoto()}>
              <Text style={styles.photoBtnText}>Save to gallery</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Full-Screen Photo Lightbox + Edit Tag / Measurement Later */}
      <Modal
        visible={lightboxPhoto !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxPhoto(null)}
      >
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setLightboxPhoto(null)} />
          {lightboxPhoto ? (
            <View style={styles.lightboxSheet}>
              <View style={styles.lightboxHeader}>
                <View style={styles.metaInline}>
                  <Pencil size={14} color={Q.accent.brass} />
                  <Text style={styles.lightboxTitle}>{lightboxPhoto.date}</Text>
                </View>
                <View style={styles.metaInline}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Delete photo"
                    hitSlop={10}
                    onPress={() => void handleDeletePhoto(lightboxPhoto.id)}
                  >
                    <Trash2 size={18} color={Q.accent.red} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close lightbox"
                    hitSlop={10}
                    onPress={() => setLightboxPhoto(null)}
                  >
                    <X size={20} color={Q.color.ink} />
                  </Pressable>
                </View>
              </View>
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                <Image source={{ uri: lightboxPhoto.uri }} style={styles.fullImage} resizeMode="contain" />
                <Text style={styles.fieldLabel}>Body part tag</Text>
                <View style={styles.chipRow}>
                  {BODY_PARTS.map((part) => (
                    <Pressable
                      key={part.id}
                      onPress={() => setEditPart(part)}
                      style={[styles.chip, editPart.id === part.id && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, editPart.id === part.id && styles.chipTextActive]}>
                        {part.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.fieldLabel}>
                  {`Add or update measurement (${editPart.unit}, optional)`}
                </Text>
                <TextInput
                  value={editValue}
                  onChangeText={setEditValue}
                  placeholder="Optional value"
                  placeholderTextColor={Q.color.mute}
                  keyboardType="decimal-pad"
                  style={styles.inputFull}
                />
                <TextInput
                  value={editNote}
                  onChangeText={setEditNote}
                  placeholder="Caption or note"
                  placeholderTextColor={Q.color.mute}
                  style={styles.inputFull}
                />
                <Pressable style={styles.photoBtn} onPress={() => void handleSaveLightbox()}>
                  <Text style={styles.photoBtnText}>Update photo</Text>
                </Pressable>
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: "row",
    gap: 18,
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
  tabTextActive: { color: Q.color.ink },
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
  filterBar: {
    gap: 8,
    paddingVertical: 14,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 14,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  chipActive: { borderColor: Q.accent.brass },
  chipText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.mute,
  },
  chipTextActive: { color: Q.color.ink },
  compareBox: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
    paddingVertical: 14,
    marginBottom: 16,
    gap: 10,
  },
  sectionEyebrow: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  compareRow: { flexDirection: "row", gap: 10 },
  compareCard: { flex: 1, gap: 4 },
  compareImg: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 12,
    backgroundColor: Q.color.surface,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingBottom: 24,
  },
  tile: {
    width: "48%",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: Q.color.surface,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  tileImg: {
    width: "100%",
    aspectRatio: 3 / 4,
  },
  tileOverlay: {
    padding: 8,
    gap: 2,
  },
  tileCap: {
    fontFamily: Q.font.sansMedium,
    fontSize: 12,
    color: Q.color.ink,
  },
  tileDate: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
  },
  chartCard: {
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.color.line,
    backgroundColor: Q.color.surface,
  },
  chartMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
  },
  chartMeta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
  },
  quickAdd: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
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
    backgroundColor: Q.color.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.bg,
  },
  list: {
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    marginTop: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  rowValue: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 16,
    color: Q.color.ink,
  },
  rowMeta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
  empty: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
    lineHeight: 20,
    marginTop: 12,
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
  lightboxSheet: {
    maxHeight: "92%",
    backgroundColor: Q.color.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 30,
    gap: 12,
  },
  lightboxHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  metaInline: { flexDirection: "row", alignItems: "center", gap: 10 },
  lightboxTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
  },
  fullImage: {
    width: "100%",
    height: 280,
    borderRadius: 14,
    backgroundColor: Q.color.surface,
  },
  sheetTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 19,
    color: Q.color.ink,
  },
  previewImg: {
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
