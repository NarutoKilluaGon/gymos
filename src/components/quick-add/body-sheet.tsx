import React, { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Camera, Image as ImageIcon, X } from "lucide-react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Q } from "@/constants/quiet";
import { recordMeasurement } from "@/storage/repositories/measurements";
import { addProgressPhoto } from "@/storage/repositories/progress-photos";
import {
  getLengthUnit,
  getLastMeasurementPart,
  setLastMeasurementPart,
  getLastMeasurementSide,
  setLastMeasurementSide,
  type LengthUnit,
  type WeightUnit,
} from "@/storage/repositories/preferences";
import type { MeasurementSide, MeasurementType, PhotoKind } from "@/types/gymos";
import { addDaysToKey, getTodayKey } from "@/utils/date";
import { hapticMedium } from "@/utils/haptics";
import { showToast } from "@/utils/toast";

export type BodySheetTab = "weight" | "measure" | "photo";

export type BodySheetProps = {
  visible: boolean;
  onClose: () => void;
  weightUnit?: WeightUnit;
  initialTab?: BodySheetTab;
  onWeightSaved?: (weight: number) => void;
  onMeasurementSaved?: () => void;
  onPhotoSaved?: () => void;
};

/** "Today" / "Yesterday" / a short date, for the backdating row. */
function dateLabelForKey(key: string | null): string {
  if (!key) return "Today";

  const today = getTodayKey();
  if (key === today) return "Today";
  if (key === addDaysToKey(today, -1)) return "Yesterday";

  return new Date(`${key}T12:00:00`).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
  });
}

const MEASUREMENT_PARTS: { id: MeasurementType; label: string; hasSides: boolean }[] = [
  { id: "biceps", label: "Biceps", hasSides: true },
  { id: "waist", label: "Waist", hasSides: false },
  { id: "chest", label: "Chest", hasSides: false },
  { id: "thigh", label: "Thigh", hasSides: true },
];

const PHOTO_POSES: { id: string; label: string; kind: PhotoKind }[] = [
  { id: "front", label: "Front", kind: "front" },
  { id: "side", label: "Side", kind: "side" },
  { id: "back", label: "Back", kind: "back" },
  { id: "free", label: "Free", kind: "custom" },
];

export function BodySheet({
  visible,
  onClose,
  weightUnit = "lb",
  initialTab = "weight",
  onWeightSaved,
  onMeasurementSaved,
  onPhotoSaved,
}: BodySheetProps) {
  const [activeTab, setActiveTab] = useState<BodySheetTab>(initialTab);

  // Weight State
  const [weightValue, setWeightValue] = useState("");

  // Measurement State
  const [part, setPart] = useState<MeasurementType>("biceps");
  const [measureValue, setMeasureValue] = useState("");
  const [lengthUnit, setLengthUnitState] = useState<LengthUnit>("in");
  const [side, setSideState] = useState<MeasurementSide>("right");
  const [customDate, setCustomDate] = useState<string | null>(null);

  // Photo State
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [pose, setPose] = useState<string>("front");
  const [photoNote, setPhotoNote] = useState("");
  const [savingPhoto, setSavingPhoto] = useState(false);
  // Synchronous guard: two taps in one frame both see `savingPhoto` as false
  // (state has not re-rendered yet), so the in-flight check needs a ref.
  const savingPhotoRef = useRef(false);

  // Load user preferences
  useEffect(() => {
    if (!visible) return;
    getLengthUnit().then(setLengthUnitState).catch(() => {});
    getLastMeasurementPart().then((p) => setPart(p as MeasurementType)).catch(() => {});
    getLastMeasurementSide().then(setSideState).catch(() => {});
  }, [visible]);

  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setActiveTab(initialTab);
    }
  }

  const resetAndClose = () => {
    setWeightValue("");
    setMeasureValue("");
    setPhotoUri(null);
    setPhotoNote("");
    setCustomDate(null);
    onClose();
  };

  // 1. SAVE WEIGH IN
  const handleSaveWeight = async () => {
    const num = parseFloat(weightValue);
    if (!Number.isFinite(num) || num <= 0) {
      showToast("Please enter a valid weight");
      return;
    }

    hapticMedium();
    try {
      // One writer, one weighing: `recordMeasurement` replaces today's
      // weight so a second weigh-in on the same day supersedes the first
      // instead of stacking a duplicate reading.
      await recordMeasurement({
        type: "weight",
        value: num,
        unit: weightUnit,
        date: customDate ?? getTodayKey(),
      });
      showToast("Weight logged", "success");
      resetAndClose();
    } catch {
      showToast("Couldn't save weight");
    }
  };

  // 2. SAVE MEASUREMENT
  const handleSaveMeasurement = async () => {
    const num = parseFloat(measureValue);
    if (!Number.isFinite(num) || num <= 0) {
      showToast("Please enter a valid measurement");
      return;
    }

    const currentPartInfo = MEASUREMENT_PARTS.find((p) => p.id === part);
    const sideToSave = currentPartInfo?.hasSides ? side : undefined;

    hapticMedium();
    try {
      await recordMeasurement({
        type: part,
        value: num,
        unit: lengthUnit,
        side: sideToSave,
        date: customDate ?? getTodayKey(),
      });

      // Persist last used part and side
      void setLastMeasurementPart(part);
      if (sideToSave) {
        void setLastMeasurementSide(sideToSave as "left" | "right");
      }

      showToast(`${part} measurement saved`, "success");
      if (onMeasurementSaved) onMeasurementSaved();
      resetAndClose();
    } catch {
      showToast("Couldn't save measurement");
    }
  };

  // 3. PHOTO SELECTION & SAVE
  const handlePickPhoto = async (fromCamera: boolean) => {
    try {
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.8,
      };

      let result: ImagePicker.ImagePickerResult;
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast("Camera access needed");
          return;
        }
        result = await ImagePicker.launchCameraAsync(options);
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          showToast("Photo library access needed");
          return;
        }
        result = await ImagePicker.launchImageLibraryAsync(options);
      }

      if (!result.canceled && result.assets?.[0]?.uri) {
        setPhotoUri(result.assets[0].uri);
      }
    } catch {
      showToast("Couldn't pick photo");
    }
  };

  const handleSavePhoto = async () => {
    // A second tap while the copy is in flight would write a second record
    // and a second file for one photo.
    if (savingPhotoRef.current) return;

    if (!photoUri) {
      showToast("Please select or take a photo first");
      return;
    }

    const selectedPose = PHOTO_POSES.find((p) => p.id === pose);
    const kind: PhotoKind = selectedPose?.kind ?? "custom";

    hapticMedium();
    savingPhotoRef.current = true;
    setSavingPhoto(true);
    try {
      await addProgressPhoto({
        uri: photoUri,
        kind,
        pose,
        note: photoNote.trim() || undefined,
        date: customDate ?? getTodayKey(),
      });
      showToast("Photo saved", "success");
      if (onPhotoSaved) onPhotoSaved();
      resetAndClose();
    } catch {
      showToast("Couldn't save photo");
    } finally {
      savingPhotoRef.current = false;
      setSavingPhoto(false);
    }
  };

  const currentPartConfig = MEASUREMENT_PARTS.find((p) => p.id === part);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={resetAndClose}
    >
      <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={styles.backdrop} onPress={resetAndClose} />

        <View style={styles.sheetContainer}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.sheetTitle}>Body</Text>
            <Pressable
              onPress={resetAndClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close body sheet"
            >
              <X size={20} color={Q.color.mute} />
            </Pressable>
          </View>

          {/* Three Text Tab Actions: Weigh in · Measure · Photo */}
          <View style={styles.tabsRow}>
            <Pressable
              onPress={() => setActiveTab("weight")}
              style={[styles.tabItem, activeTab === "weight" && styles.tabItemActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === "weight" }}
              accessibilityLabel="Weigh in tab"
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === "weight" && styles.tabTextActive,
                ]}
              >
                Weigh in
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab("measure")}
              style={[styles.tabItem, activeTab === "measure" && styles.tabItemActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === "measure" }}
              accessibilityLabel="Measure tab"
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === "measure" && styles.tabTextActive,
                ]}
              >
                Measure
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab("photo")}
              style={[styles.tabItem, activeTab === "photo" && styles.tabItemActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === "photo" }}
              accessibilityLabel="Photo tab"
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === "photo" && styles.tabTextActive,
                ]}
              >
                Photo
              </Text>
            </Pressable>
          </View>

          {/* Backdating applies to all three tabs. Null means today. */}
          <View style={styles.dateRow}>
            <Text style={styles.fieldLabel}>Date</Text>
            <View style={styles.dateControls}>
              <Pressable
                onPress={() =>
                  setCustomDate(
                    addDaysToKey(customDate ?? getTodayKey(), -1),
                  )
                }
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Previous day"
                style={styles.dateStep}
              >
                <Text style={styles.dateStepText}>‹</Text>
              </Pressable>

              <Text style={styles.dateValue}>{dateLabelForKey(customDate)}</Text>

              <Pressable
                onPress={() => {
                  const next = addDaysToKey(
                    customDate ?? getTodayKey(),
                    1,
                  );
                  setCustomDate(next === getTodayKey() ? null : next);
                }}
                disabled={customDate === null}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Next day"
                accessibilityState={{ disabled: customDate === null }}
                style={[
                  styles.dateStep,
                  customDate === null && styles.dateStepDisabled,
                ]}
              >
                <Text style={styles.dateStepText}>›</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={styles.contentScroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* 1. TAB: WEIGH IN */}
            {activeTab === "weight" && (
              <View style={styles.tabContent}>
                <Text style={styles.fieldLabel}>Weight ({weightUnit})</Text>
                <View style={styles.inputBox}>
                  <TextInput
                    value={weightValue}
                    onChangeText={setWeightValue}
                    placeholder={`e.g. 172.5`}
                    placeholderTextColor={Q.color.mute}
                    keyboardType="decimal-pad"
                    style={styles.textInput}
                    accessibilityLabel="Weight value"
                    autoFocus
                  />
                  <Text style={styles.inputUnit}>{weightUnit}</Text>
                </View>

                {/* Save Button */}
                <Pressable
                  onPress={handleSaveWeight}
                  style={styles.primaryButton}
                  accessibilityRole="button"
                  accessibilityLabel="Save weight"
                >
                  <Text style={styles.primaryButtonText}>Save</Text>
                </Pressable>
              </View>
            )}

            {/* 2. TAB: MEASURE */}
            {activeTab === "measure" && (
              <View style={styles.tabContent}>
                {/* Part Picker: Biceps · Waist · Chest · Thigh */}
                <Text style={styles.fieldLabel}>Part</Text>
                <View style={styles.subTabsRow}>
                  {MEASUREMENT_PARTS.map((p) => {
                    const active = part === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setPart(p.id)}
                        style={[styles.subTabItem, active && styles.subTabItemActive]}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={p.label}
                      >
                        <Text
                          style={[
                            styles.subTabText,
                            active && styles.subTabTextActive,
                          ]}
                        >
                          {p.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Left / Right text toggle for arms and thighs */}
                {currentPartConfig?.hasSides && (
                  <View style={styles.sideToggleRow}>
                    <Text style={styles.fieldLabel}>Side</Text>
                    <View style={styles.sideButtons}>
                      <Pressable
                        onPress={() => setSideState("left")}
                        style={[
                          styles.sideButton,
                          side === "left" && styles.sideButtonActive,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Left"
                      >
                        <Text
                          style={[
                            styles.sideButtonText,
                            side === "left" && styles.sideButtonTextActive,
                          ]}
                        >
                          Left
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setSideState("right")}
                        style={[
                          styles.sideButton,
                          side === "right" && styles.sideButtonActive,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Right"
                      >
                        <Text
                          style={[
                            styles.sideButtonText,
                            side === "right" && styles.sideButtonTextActive,
                          ]}
                        >
                          Right
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                )}

                {/* Numeric Field */}
                <Text style={styles.fieldLabel}>Circumference ({lengthUnit})</Text>
                <View style={styles.inputBox}>
                  <TextInput
                    value={measureValue}
                    onChangeText={setMeasureValue}
                    placeholder={`e.g. 15.5`}
                    placeholderTextColor={Q.color.mute}
                    keyboardType="decimal-pad"
                    style={styles.textInput}
                    accessibilityLabel="Measurement value"
                  />
                  <Text style={styles.inputUnit}>{lengthUnit}</Text>
                </View>

                {/* Save Button */}
                <Pressable
                  onPress={handleSaveMeasurement}
                  style={styles.primaryButton}
                  accessibilityRole="button"
                  accessibilityLabel="Save measurement"
                >
                  <Text style={styles.primaryButtonText}>Save</Text>
                </Pressable>
              </View>
            )}

            {/* 3. TAB: PHOTO */}
            {activeTab === "photo" && (
              <View style={styles.tabContent}>
                {/* Pose Text Tabs: Front · Side · Back · Free */}
                <Text style={styles.fieldLabel}>Pose</Text>
                <View style={styles.subTabsRow}>
                  {PHOTO_POSES.map((p) => {
                    const active = pose === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setPose(p.id)}
                        style={[styles.subTabItem, active && styles.subTabItemActive]}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={p.label}
                      >
                        <Text
                          style={[
                            styles.subTabText,
                            active && styles.subTabTextActive,
                          ]}
                        >
                          {p.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Camera / Library Buttons */}
                <View style={styles.photoActionsRow}>
                  <Pressable
                    onPress={() => handlePickPhoto(true)}
                    style={styles.photoActionBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Take photo"
                  >
                    <Camera size={18} color={Q.color.ink} />
                    <Text style={styles.photoActionText}>Take photo</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => handlePickPhoto(false)}
                    style={styles.photoActionBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Choose from library"
                  >
                    <ImageIcon size={18} color={Q.color.ink} />
                    <Text style={styles.photoActionText}>Choose</Text>
                  </Pressable>
                </View>

                {photoUri ? (
                  <View style={styles.previewBlock}>
                    <Image
                      source={{ uri: photoUri }}
                      style={styles.previewImage}
                      contentFit="cover"
                      accessibilityLabel="Selected photo preview"
                      testID="photo-preview"
                    />

                    <View style={styles.previewActions}>
                      <Pressable
                        onPress={() => handlePickPhoto(true)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Retake photo"
                      >
                        <Text style={styles.previewActionText}>Retake</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => handlePickPhoto(false)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Choose another photo"
                      >
                        <Text style={styles.previewActionText}>Choose another</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => setPhotoUri(null)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Remove selected photo"
                      >
                        <Text style={styles.previewActionText}>Remove</Text>
                      </Pressable>
                    </View>

                    <Text style={styles.previewHint}>
                      Nothing is saved until you tap Save.
                    </Text>
                  </View>
                ) : null}

                {/* Optional Note */}
                <Text style={styles.fieldLabel}>Note (optional)</Text>
                <View style={styles.inputBox}>
                  <TextInput
                    value={photoNote}
                    onChangeText={setPhotoNote}
                    placeholder="Morning check-in..."
                    placeholderTextColor={Q.color.mute}
                    style={styles.textInput}
                    accessibilityLabel="Photo note"
                  />
                </View>

                {/* Save Button */}
                <Pressable
                  onPress={handleSavePhoto}
                  disabled={savingPhoto}
                  style={[styles.primaryButton, savingPhoto && styles.primaryButtonDisabled]}
                  accessibilityRole="button"
                  accessibilityLabel="Save photo"
                >
                  <Text style={styles.primaryButtonText}>
                    {savingPhoto ? "Saving…" : "Save"}
                  </Text>
                </Pressable>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },
  sheetContainer: {
    backgroundColor: Q.color.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 36,
    maxHeight: "85%",
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  sheetTitle: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 20,
    color: Q.color.ink,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  dateControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  dateStep: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  dateStepDisabled: {
    opacity: 0.3,
  },
  dateStepText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 20,
    color: Q.color.ink,
  },
  dateValue: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
    minWidth: 70,
    textAlign: "center",
  },
  tabsRow: {
    flexDirection: "row",
    gap: 20,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    paddingBottom: 8,
    marginBottom: 18,
  },
  tabItem: {
    paddingVertical: 6,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabItemActive: {
    borderBottomColor: Q.color.ink,
  },
  tabText: {
    fontSize: 15,
    fontFamily: Q.font.sansMedium,
    color: Q.color.mute,
  },
  tabTextActive: {
    color: Q.color.ink,
  },
  contentScroll: {
    flexGrow: 0,
  },
  tabContent: {
    gap: 12,
  },
  fieldLabel: {
    fontSize: 13,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 56,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 14,
    paddingHorizontal: 16,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    fontFamily: Q.font.sansRegular,
    color: Q.color.ink,
    paddingVertical: 0,
  },
  inputUnit: {
    fontSize: 14,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    marginLeft: 8,
  },
  subTabsRow: {
    flexDirection: "row",
    gap: 14,
    marginBottom: 4,
  },
  subTabItem: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Q.color.line,
  },
  subTabItemActive: {
    borderColor: Q.color.ink,
    backgroundColor: Q.color.surface2,
  },
  subTabText: {
    fontSize: 13,
    fontFamily: Q.font.sansMedium,
    color: Q.color.mute,
  },
  subTabTextActive: {
    color: Q.color.ink,
  },
  sideToggleRow: {
    gap: 8,
    marginVertical: 4,
  },
  sideButtons: {
    flexDirection: "row",
    gap: 10,
  },
  sideButton: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Q.color.line,
    alignItems: "center",
    justifyContent: "center",
  },
  sideButtonActive: {
    borderColor: Q.color.ink,
    backgroundColor: Q.color.surface2,
  },
  sideButtonText: {
    fontSize: 14,
    fontFamily: Q.font.sansMedium,
    color: Q.color.mute,
  },
  sideButtonTextActive: {
    color: Q.color.ink,
  },
  photoActionsRow: {
    flexDirection: "row",
    gap: 12,
    marginVertical: 8,
  },
  photoActionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  photoActionText: {
    fontSize: 14,
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
  },
  previewBlock: {
    marginTop: 4,
    gap: 8,
  },
  previewImage: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 14,
    backgroundColor: Q.color.surface2,
  },
  previewActions: {
    flexDirection: "row",
    gap: 20,
    minHeight: 44,
    alignItems: "center",
  },
  previewActionText: {
    fontSize: 14,
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
  },
  previewHint: {
    fontSize: 13,
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
  },
  primaryButtonDisabled: {
    opacity: 0.5,
  },
  primaryButton: {
    height: 56,
    borderRadius: 14,
    backgroundColor: Q.color.ink,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  primaryButtonText: {
    fontSize: 16,
    fontFamily: Q.font.sansMedium,
    fontWeight: "600",
    color: Q.color.bg,
  },
});
