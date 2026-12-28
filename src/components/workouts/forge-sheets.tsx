import { Image } from "expo-image";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dumbbell,
  FileText,
  Flame,
  HelpCircle,
  Layers,
  Link2,
  Pause,
  Pencil,
  Play,
  Plus,
  Target,
  Trash2,
  Unlink2,
} from "lucide-react-native";

import { ListRow } from "@/components/ds/list-row";
import {
  Button,
  Field,
  Label,
  Pill,
  Sheet,
} from "@/components/workouts/forge-ui";
import { F } from "@/constants/forge-theme";
import { Q, alpha } from "@/constants/quiet";
import * as ImagePicker from "expo-image-picker";
import { addProgressPhoto, deleteProgressPhoto } from "@/storage/repositories/progress-photos";
import { showToast } from "@/utils/toast";
import { type MuscleGroup } from "@/data/exercises";
import { MUSCLES_BY_GROUP } from "@/data/muscles";
import {
  exerciseMatchesQuery,
  findSimilarExercise,
  MUSCLE_ORDER,
  normalizeName,
} from "@/services/forge/catalog";
import { round1, type WeightUnit } from "@/services/forge/load";
import { DEFAULT_BAR, platesFor } from "@/services/forge/plates";
import {
  getMonthGrid,
  getMonthStats,
  type CalendarDaySummary,
  type MonthCell,
} from "@/services/forge/calendar";
import { dateFromKey, getTodayKey } from "@/utils/date";
import { dayFor, PLAN_TEMPLATES } from "@/services/forge/plan";
import { displayName, plural } from "@/utils/format";
import type { CatalogExercise, LoadType, Plan } from "@/types/forge";
import type { SessionPr, WorkoutSession } from "@/types/gymos";

const LOAD_TYPES: readonly { type: LoadType; label: string }[] = [
  { type: "barbell", label: "Barbell" },
  { type: "dumbbell", label: "Dumbbell" },
  { type: "machine", label: "Machine" },
  { type: "cable", label: "Cable" },
  { type: "bodyweight", label: "Bodyweight" },
  { type: "assisted", label: "Assisted" },
  { type: "timed", label: "Timed" },
  { type: "other", label: "Other" },
];

/** Search the catalogue, filter by muscle, or add your own exercise. */
export function ExercisePickerSheet({
  visible,
  onClose,
  catalog,
  onPick,
  onCreate,
  title = "Add exercise",
}: {
  visible: boolean;
  onClose: () => void;
  catalog: readonly CatalogExercise[];
  onPick: (exercise: CatalogExercise) => void;
  onCreate: (
    name: string,
    muscle: MuscleGroup,
    bodyweight: boolean,
    extra?: {
      loadType?: LoadType;
      primaryMuscles?: string[];
    },
  ) => Promise<CatalogExercise | null>;
  title?: string;
}) {
  const [query, setQuery] = useState("");
  const [filterMuscle, setFilterMuscle] = useState<MuscleGroup | null>(null);

  // Create form state: No pre-selected Chest
  const [createMuscleGroup, setCreateMuscleGroup] = useState<MuscleGroup | null>(null);
  const [selectedSubMuscles, setSelectedSubMuscles] = useState<string[]>([]);
  const [otherMuscleText, setOtherMuscleText] = useState("");
  const [showOtherInput, setShowOtherInput] = useState(false);
  const [createLoadType, setCreateLoadType] = useState<LoadType>("barbell");

  const shown = useMemo(
    () =>
      catalog.filter(
        (entry) =>
          (!filterMuscle || entry.muscleGroup === filterMuscle) &&
          exerciseMatchesQuery(entry, query),
      ),
    [catalog, filterMuscle, query],
  );

  const exact = catalog.some(
    (entry) =>
      entry.name.toLowerCase() === query.trim().toLowerCase() ||
      normalizeName(entry.name) === normalizeName(query),
  );

  const duplicateCandidate = useMemo(() => {
    if (!query.trim() || exact) return undefined;
    return findSimilarExercise(catalog, query);
  }, [catalog, query, exact]);

  // One pick (or create) per opening.
  const picking = useRef(false);

  const resetCreateForm = () => {
    setCreateMuscleGroup(null);
    setSelectedSubMuscles([]);
    setOtherMuscleText("");
    setShowOtherInput(false);
    setCreateLoadType("barbell");
  };

  const close = () => {
    setQuery("");
    resetCreateForm();
    onClose();
  };

  useEffect(() => {
    if (visible) {
      picking.current = false;
    }
  }, [visible]);

  const isBw = createLoadType === "bodyweight" || createLoadType === "assisted";

  const handleToggleSubMuscle = (sub: string) => {
    setSelectedSubMuscles((prev) =>
      prev.includes(sub) ? prev.filter((m) => m !== sub) : [...prev, sub],
    );
  };

  return (
    <Sheet visible={visible} onClose={close} title={title}>
      <Field
        placeholder="Search exercises"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.horizontalTabs}
      >
        <Pressable
          onPress={() => setFilterMuscle(null)}
          style={[s.textTab, !filterMuscle && s.textTabActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: !filterMuscle }}
        >
          <Text style={[s.textTabText, !filterMuscle && s.textTabTextActive]}>All</Text>
        </Pressable>
        {MUSCLE_ORDER.map((group) => {
          const active = filterMuscle === group;
          return (
            <Pressable
              key={group}
              onPress={() => setFilterMuscle(active ? null : group)}
              style={[s.textTab, active && s.textTabActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[s.textTabText, active && s.textTabTextActive]}>{group}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {shown.map((entry) => (
        <Pressable
          key={entry.id}
          accessibilityRole="button"
          onPress={() => {
            if (picking.current) return;

            picking.current = true;
            onPick(entry);
            close();
          }}
          style={({ pressed }) => [s.row, pressed && s.pressed]}
        >
          <Text style={s.rowName}>{entry.name}</Text>
          <Text style={s.rowMeta}>
            {entry.muscleGroup}
            {entry.bodyweight ? " · BW" : ""}
          </Text>
        </Pressable>
      ))}

      {shown.length === 0 ? (
        <Text style={s.empty}>No match. Add it below.</Text>
      ) : null}

      {query.trim() && !exact ? (
        <View style={s.create}>
          <Label>{`Add "${query.trim()}"`}</Label>

          {duplicateCandidate ? (
            <View style={s.dupWarning}>
              <Text style={s.dupText}>
                Did you mean{" "}
                <Text
                  style={s.dupLink}
                  onPress={() => {
                    if (picking.current) return;
                    picking.current = true;
                    onPick(duplicateCandidate);
                    close();
                  }}
                >
                  {duplicateCandidate.name}
                </Text>
                ?
              </Text>
            </View>
          ) : null}

          {/* 1. Muscle Group (REQUIRED) */}
          <Label>Muscle group *</Label>
          <View style={s.wrap}>
            {MUSCLE_ORDER.map((group) => (
              <Pill
                key={group}
                label={group}
                active={createMuscleGroup === group}
                onPress={() => {
                  setCreateMuscleGroup(group);
                  setSelectedSubMuscles([]);
                  setShowOtherInput(false);
                  setOtherMuscleText("");
                }}
              />
            ))}
          </View>

          {/* 2. Specific Muscles Chips for selected group */}
          {createMuscleGroup ? (
            <View style={s.subMusclesBlock}>
              <Label>Specific muscles</Label>
              <View style={s.wrap}>
                {MUSCLES_BY_GROUP[createMuscleGroup].map((sub) => (
                  <Pill
                    key={sub}
                    label={sub}
                    active={selectedSubMuscles.includes(sub)}
                    onPress={() => handleToggleSubMuscle(sub)}
                  />
                ))}
                <Pill
                  label="Other..."
                  active={showOtherInput}
                  onPress={() => setShowOtherInput((prev) => !prev)}
                />
              </View>
              {showOtherInput ? (
                <Field
                  placeholder="Additional muscle name"
                  value={otherMuscleText}
                  onChangeText={setOtherMuscleText}
                  autoCorrect={false}
                />
              ) : null}
            </View>
          ) : null}

          {/* 3. Load Type */}
          <Label>Load type</Label>
          <View style={s.wrap}>
            {LOAD_TYPES.map(({ type, label }) => (
              <Pill
                key={type}
                label={label}
                active={createLoadType === type}
                onPress={() => setCreateLoadType(type)}
              />
            ))}
          </View>

          <Button
            label="Add exercise"
            disabled={!createMuscleGroup}
            onPress={() => {
              if (picking.current || !createMuscleGroup) return;

              const allMuscles = [...selectedSubMuscles];
              if (otherMuscleText.trim() && !allMuscles.includes(otherMuscleText.trim())) {
                allMuscles.push(otherMuscleText.trim());
              }

              picking.current = true;
              void onCreate(query.trim(), createMuscleGroup, isBw, {
                loadType: createLoadType,
                primaryMuscles: allMuscles.length > 0 ? allMuscles : undefined,
              }).then((created) => {
                if (!created) {
                  picking.current = false;
                  return;
                }

                onPick(created);
                close();
              });
            }}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

export function NoteSheet({
  visible,
  onClose,
  title,
  initial,
  onSave,
  subtitle,
  placeholder = "How did it feel?",
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  initial: string;
  onSave: (note: string) => void;
  subtitle?: string;
  placeholder?: string;
}) {
  const [value, setValue] = useState(initial);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          label="Save"
          onPress={() => {
            onSave(value);
            onClose();
          }}
        />
      }
    >
      {subtitle ? (
        <Text style={s.rowMeta}>{subtitle}</Text>
      ) : null}
      <Field
        placeholder={placeholder}
        value={value}
        onChangeText={setValue}
        multiline
        style={s.note}
      />
    </Sheet>
  );
}

export function RepTargetSheet({
  visible,
  onClose,
  title,
  initial,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  initial: string;
  onSave: (target: string) => void;
}) {
  const [value, setValue] = useState(initial);

  const presets = ["5", "8", "8-10", "10-12", "8+", "AMRAP"];

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={`Rep target · ${title}`}
      footer={
        <Button
          label="Save"
          onPress={() => {
            onSave(value.trim());
            onClose();
          }}
        />
      }
    >
      <Field
        placeholder="e.g. 8-10, 8+, AMRAP"
        value={value}
        onChangeText={setValue}
        autoCorrect={false}
      />
      <Label>Presets</Label>
      <View style={s.wrap}>
        {presets.map((preset) => (
          <Pill
            key={preset}
            label={preset}
            active={value === preset}
            onPress={() => setValue(preset)}
          />
        ))}
      </View>
      <Text style={s.rowMeta}>
        8+ means at least 8 reps with room to push further. AMRAP means as many reps as possible with clean form.
      </Text>
    </Sheet>
  );
}

export function PlatesSheet({
  visible,
  onClose,
  weight,
  unit,
  barKg,
}: {
  visible: boolean;
  onClose: () => void;
  /** Target load in `unit`. */
  weight: number;
  unit: WeightUnit;
  barKg: number;
}) {
  const bar = unit === "kg" ? barKg : DEFAULT_BAR.lb;
  const result = platesFor(weight, bar, unit);

  return (
    <Sheet visible={visible} onClose={onClose} title="Plates">
      <Text style={s.big}>{`${round1(weight)} ${unit}`}</Text>
      <Text style={s.rowMeta}>{`Bar ${bar} ${unit}. Plates listed below go on each side so both sides match.`}</Text>

      {result.belowBar ? (
        <Text style={s.empty}>Lighter than the empty bar.</Text>
      ) : result.perSide.length === 0 ? (
        <Text style={s.empty}>Just the bar.</Text>
      ) : (
        <View style={s.plates}>
          <Label>Each side</Label>
          <View style={s.wrap}>
            {result.perSide.map((plate, index) => (
              <View key={`${plate}-${index}`} style={s.plate}>
                <Text style={s.plateText}>{plate}</Text>
              </View>
            ))}
          </View>
          {result.leftover > 0 ? (
            <Text style={s.rowMeta}>
              {`${result.leftover} ${unit} can't be loaded with standard plates.`}
            </Text>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

export function FinishSheet({
  visible,
  onClose,
  open,
  filledOpen = 0,
  onFinish,
}: {
  visible: boolean;
  onClose: () => void;
  /** Sets not ticked off yet. */
  open: number;
  /** Unticked sets that already have typed weight or reps. */
  filledOpen?: number;
  onFinish: (mode: "keep" | "complete" | "drop") => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Finish workout?">
      {open > 0 ? (
        <Text style={s.rowMeta}>
          {filledOpen > 0
            ? `${filledOpen} unticked set${filledOpen === 1 ? " has" : "s have"} numbers typed in. Finishing saves filled sets and drops blank rows.`
            : `${open} blank set${open === 1 ? "" : "s"} will be skipped when you finish.`}
        </Text>
      ) : (
        <Text style={s.rowMeta}>Everything is ticked off and ready to save.</Text>
      )}
      <View style={s.actions}>
        <Button
          label={open > 0 && filledOpen > 0 ? "Save filled sets & finish" : "Finish workout"}
          onPress={() => onFinish(open > 0 ? "complete" : "keep")}
        />
        <Button kind="ghost" label="Keep training" onPress={onClose} />
      </View>
    </Sheet>
  );
}

const WORKOUT_FEEL_OPTIONS: readonly { value: 1 | 2 | 3 | 4; label: string }[] = [
  { value: 1, label: "Wrecked" },
  { value: 2, label: "Tough" },
  { value: 3, label: "Good" },
  { value: 4, label: "Energized" },
];

export function SummarySheet({
  visible,
  onClose,
  durationLabel,
  volumeLabel,
  sets,
  prs,
  names,
  trimmed,
  formatPr,
  sessionId,
  onPhotoAdded,
  feel,
  onSelectFeel,
}: {
  visible: boolean;
  onClose: () => void;
  durationLabel: string;
  volumeLabel: string;
  sets: number;
  prs: readonly SessionPr[];
  names: Record<string, string>;
  trimmed: boolean;
  formatPr: (pr: SessionPr) => string;
  sessionId?: string;
  onPhotoAdded?: (photoUri: string) => void;
  feel?: 1 | 2 | 3 | 4;
  onSelectFeel?: (feel: 1 | 2 | 3 | 4) => void;
}) {
  const trophyScale = useRef(new Animated.Value(1)).current;
  const isReduced = useRef(process.env.NODE_ENV === "test");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [feelExpanded, setFeelExpanded] = useState(false);

  const handleClose = () => {
    setPhotoUri(null);
    setPhotoId(null);
    onClose();
  };

  useEffect(() => {
    if (process.env.NODE_ENV === "test") return;
    try {
      AccessibilityInfo.isReduceMotionEnabled()
        ?.then((e) => {
          isReduced.current = e;
        })
        ?.catch(() => {});
    } catch {}
  }, []);

  useEffect(() => {
    if (!visible) return;
    if (isReduced.current || process.env.NODE_ENV === "test") {
      trophyScale.setValue(1);
      return;
    }
    trophyScale.setValue(0.85);
    Animated.sequence([
      Animated.timing(trophyScale, {
        toValue: 1.25,
        duration: 250,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(trophyScale, {
        toValue: 1,
        damping: 12,
        stiffness: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [visible, trophyScale]);

  const handleAddPhoto = async () => {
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
        const uri = result.assets[0].uri;
        setPhotoUri(uri);
      }
    } catch {
      showToast("Couldn't add photo");
    }
  };

  const handleSavePhoto = async () => {
    if (!photoUri || !sessionId || savingPhoto) return;
    setSavingPhoto(true);
    try {
      const photo = await addProgressPhoto({ uri: photoUri, kind: "workout", sessionId, date: getTodayKey() });
      setPhotoId(photo.id);
      onPhotoAdded?.(photoUri);
      showToast("Photo attached", "success");
    } catch { showToast("Couldn't add photo"); }
    finally { setSavingPhoto(false); }
  };

  const handleRemovePhoto = async () => {
    if (photoId) {
      await deleteProgressPhoto(photoId).catch(() => {});
    }
    setPhotoUri(null);
    setPhotoId(null);
  };

  return (
    <Sheet
      visible={visible}
      onClose={handleClose}
      title="Workout done"
      footer={<Button label="Finish" onPress={handleClose} />}
    >
      <View style={s.summaryStatsList}>
        <View style={s.summaryStatRow}>
          <Text style={s.summaryStatLabel}>Duration</Text>
          <Text style={s.summaryStatValue}>{durationLabel}</Text>
        </View>
        <View style={s.summaryStatRow}>
          <Text style={s.summaryStatLabel}>Volume</Text>
          <Text style={s.summaryStatValue}>{volumeLabel}</Text>
        </View>
        <View style={s.summaryStatRow}>
          <Text style={s.summaryStatLabel}>Sets</Text>
          <Text style={s.summaryStatValue}>{String(sets)}</Text>
        </View>
        {prs.length > 0 ? (
          <View style={s.summaryStatRow}>
            <Text style={s.summaryStatLabel}>Records</Text>
            <Text style={s.summaryStatValue}>{String(prs.length)}</Text>
          </View>
        ) : null}
      </View>
      {trimmed ? (
        <Text style={s.rowMeta}>
          You were idle for a while, so the clock stopped shortly after your last set.
        </Text>
      ) : null}
      {onSelectFeel ? (
        <View style={{ marginTop: 14, gap: 8 }}>
          <Label>How did this workout feel?</Label>
          {feel && !feelExpanded ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Workout feel: ${WORKOUT_FEEL_OPTIONS.find((o) => o.value === feel)?.label ?? "Good"}. Tap to change`}
              onPress={() => setFeelExpanded(true)}
              style={{ alignSelf: "flex-start" }}
            >
              <Pill
                label={`${WORKOUT_FEEL_OPTIONS.find((o) => o.value === feel)?.label ?? "Good"} · Change`}
                active
                onPress={() => setFeelExpanded(true)}
              />
            </Pressable>
          ) : (
            <View style={s.wrap}>
              {WORKOUT_FEEL_OPTIONS.map((opt) => (
                <Pill
                  key={opt.value}
                  label={opt.label}
                  active={feel === opt.value}
                  onPress={() => {
                    onSelectFeel(opt.value);
                    setFeelExpanded(false);
                  }}
                />
              ))}
            </View>
          )}
        </View>
      ) : null}
      {prs.length > 0 ? (
        <View style={{ marginTop: 14 }}>
          <Text style={s.sectionTitle}>New records</Text>
          {prs.map((pr, index) => (
            <SummaryPrRow
              key={pr.exerciseId}
              name={names[pr.exerciseId] ?? pr.exerciseId}
              prText={formatPr(pr)}
              index={index}
            />
          ))}
        </View>
      ) : null}
      <View style={{ marginTop: 16, alignItems: "center" }}>
        {photoUri ? (
          <View style={{ alignSelf: "stretch", gap: 12 }}>
            <Image source={{ uri: photoUri }} style={{ width: "100%", height: 220 }} contentFit="contain" accessibilityLabel="Selected workout photo preview" />
            {!photoId ? <>
              <Button label="Choose another" onPress={handleAddPhoto} />
              <Button label={savingPhoto ? "Saving…" : "Save photo"} onPress={handleSavePhoto} disabled={savingPhoto} />
            </> : <Text style={{ color: Q.color.mute }}>Photo added</Text>}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remove photo"
              onPress={handleRemovePhoto}
              hitSlop={8}
            >
              <Text style={{ fontFamily: Q.font.sansRegular, fontSize: 13, color: Q.color.mute }}>
                Remove
              </Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a photo"
            onPress={handleAddPhoto}
            hitSlop={10}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: Q.color.lineStrong,
            }}
          >
            <Camera size={16} color={Q.color.ink} />
            <Text style={{ fontFamily: Q.font.sansMedium, fontSize: 13, color: Q.color.ink }}>
              Add a photo
            </Text>
          </Pressable>
        )}
      </View>
    </Sheet>
  );
}

export function StaleSessionSheet({
  visible,
  onClose,
  sessionName,
  startDate,
  onFinishAsItWas,
  onDiscard,
  onResumeToday,
}: {
  visible: boolean;
  onClose: () => void;
  sessionName: string;
  startDate?: string;
  onFinishAsItWas: () => void;
  onDiscard: () => void;
  onResumeToday: () => void;
}) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Workout left open"
      footer={<Button kind="ghost" label="Cancel" onPress={onClose} />}
    >
      <Text style={s.rowMeta}>
        {`"${sessionName}" was started ${startDate ? `on ${startDate}` : "previously"} and never finished. What would you like to do?`}
      </Text>
      <View style={[s.actions, { marginTop: 16 }]}>
        <Button
          label="Finish as it was"
          onPress={onFinishAsItWas}
        />
        <Button
          kind="ghost"
          label="Resume today"
          onPress={onResumeToday}
        />
        <Button
          kind="danger"
          label="Discard workout"
          onPress={onDiscard}
        />
      </View>
    </Sheet>
  );
}

function SummaryPrRow({
  name,
  prText,
  index,
}: {
  name: string;
  prText: string;
  index: number;
}) {
  const opacity = useRef(
    new Animated.Value(process.env.NODE_ENV === "test" ? 1 : 0),
  ).current;
  const translateY = useRef(
    new Animated.Value(process.env.NODE_ENV === "test" ? 0 : 12),
  ).current;

  useEffect(() => {
    if (process.env.NODE_ENV === "test") return;
    const delay = Math.min(index * 60, 400);
    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    }, delay);
    return () => clearTimeout(timer);
  }, [index, opacity, translateY]);

  return (
    <Animated.View
      style={[
        s.summaryPrRow,
        {
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <View style={s.summaryPrLeft}>
        <View style={s.prDot} />
        <Text style={s.rowName}>{name}</Text>
      </View>
      <Text style={s.prText}>{prText}</Text>
    </Animated.View>
  );
}

export function NewPlanSheet({
  visible,
  onClose,
  onCreate,
}: {
  visible: boolean;
  onClose: () => void;
  onCreate: (template: string | null, name: string) => void;
}) {
  const [name, setName] = useState("");

  return (
    <Sheet visible={visible} onClose={onClose} title="New plan">
      <Field placeholder="Plan name (optional)" value={name} onChangeText={setName} />
      <Label>Start from</Label>
      {Object.keys(PLAN_TEMPLATES).map((key) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          onPress={() => {
            onCreate(key, name);
            setName("");
            onClose();
          }}
          style={({ pressed }) => [s.row, pressed && s.pressed]}
        >
          <Text style={s.rowName}>{key}</Text>
          <Text style={s.rowMeta}>
            {`${PLAN_TEMPLATES[key]?.length ?? 0} days`}
          </Text>
        </Pressable>
      ))}
      <View style={s.actions}>
        <Button
          kind="ghost"
          label="Blank plan"
          onPress={() => {
            onCreate(null, name);
            setName("");
            onClose();
          }}
        />
      </View>
    </Sheet>
  );
}

export function ConfirmSheet({
  visible,
  onClose,
  title,
  body,
  confirmLabel,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Text style={s.rowMeta}>{body}</Text>
      <View style={s.actions}>
        <Button
          kind="danger"
          label={confirmLabel}
          onPress={() => {
            onConfirm();
            onClose();
          }}
        />
        <Button kind="ghost" label="Cancel" onPress={onClose} />
      </View>
    </Sheet>
  );
}

/** Overflow options for a specific exercise in ForgeSession. */
export function ExerciseMenuSheet({
  visible,
  onClose,
  exerciseName,
  isBodyweight,
  isSuperset,
  canMoveUp,
  canMoveDown,
  onNote,
  onPinnedCue,
  onSwap,
  onPlates,
  onTargetReps,
  onToggleSuperset,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  visible: boolean;
  onClose: () => void;
  exerciseName: string;
  isBodyweight?: boolean;
  isSuperset?: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onNote: () => void;
  onPinnedCue?: () => void;
  onSwap: () => void;
  onPlates?: () => void;
  onTargetReps?: () => void;
  onToggleSuperset: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemove: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={exerciseName}>
      <ListRow
        icon={<FileText size={18} color={F.mute} />}
        title="Session note (today only)"
        onPress={() => {
          onClose();
          onNote();
        }}
      />
      {onPinnedCue ? (
        <ListRow
          icon={<Pencil size={18} color={F.mute} />}
          title="Pinned cue (every session)"
          onPress={() => {
            onClose();
            onPinnedCue();
          }}
        />
      ) : null}
      {onTargetReps ? (
        <ListRow
          icon={<Target size={18} color={F.mute} />}
          title="Target reps"
          onPress={() => {
            onClose();
            onTargetReps();
          }}
        />
      ) : null}
      <ListRow
        icon={<ArrowLeftRight size={18} color={F.mute} />}
        title="Swap exercise"
        onPress={() => {
          onClose();
          onSwap();
        }}
      />
      {!isBodyweight && onPlates ? (
        <ListRow
          icon={<Layers size={18} color={F.mute} />}
          title="Plates calculator"
          onPress={() => {
            onClose();
            onPlates();
          }}
        />
      ) : null}
      <ListRow
        icon={isSuperset ? <Unlink2 size={18} color={F.mute} /> : <Link2 size={18} color={F.mute} />}
        title={isSuperset ? "Unlink superset" : "Superset with next"}
        onPress={() => {
          onClose();
          onToggleSuperset();
        }}
      />
      {canMoveUp && onMoveUp ? (
        <ListRow
          icon={<ArrowUp size={18} color={F.mute} />}
          title="Move up"
          onPress={() => {
            onClose();
            onMoveUp();
          }}
        />
      ) : null}
      {canMoveDown && onMoveDown ? (
        <ListRow
          icon={<ArrowDown size={18} color={F.mute} />}
          title="Move down"
          onPress={() => {
            onClose();
            onMoveDown();
          }}
        />
      ) : null}
      <ListRow
        icon={<Trash2 size={18} color={F.bad} />}
        title="Remove"
        destructive
        separator={false}
        onPress={() => {
          onClose();
          onRemove();
        }}
      />
    </Sheet>
  );
}

/** Long-press options for a specific set in ForgeSession. */
export function SetMenuSheet({
  visible,
  onClose,
  setNumber,
  isWarmup,
  isFailure,
  rir,
  onSetRir,
  onToggleWarmup,
  onToggleFailure,
  onRemove,
}: {
  visible: boolean;
  onClose: () => void;
  setNumber: number;
  isWarmup?: boolean;
  isFailure?: boolean;
  rir?: number;
  onSetRir?: (rir: number | undefined) => void;
  onToggleWarmup: () => void;
  onToggleFailure: () => void;
  onRemove: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={`Set ${setNumber} options`}>
      <ListRow
        icon={<Flame size={18} color={isFailure ? F.bad : F.mute} />}
        title={isFailure ? "Remove failure mark" : "Mark as to failure"}
        subtitle="Zero reps left in the tank (RIR 0)"
        onPress={() => {
          onClose();
          onToggleFailure();
        }}
      />
      <ListRow
        icon={<Dumbbell size={18} color={isWarmup ? F.warm : F.mute} />}
        title={isWarmup ? "Make work set" : "Mark as warm-up"}
        subtitle="Warm-ups don't count toward volume or PRs"
        onPress={() => {
          onClose();
          onToggleWarmup();
        }}
      />
      {onSetRir ? (
        <View style={{ paddingVertical: 10, gap: 8 }}>
          <Label>Reps in reserve (RIR)</Label>
          <View style={s.wrap}>
            {[0, 1, 2, 3, 4].map((val) => (
              <Pill
                key={val}
                label={val === 0 ? "0 (Fail)" : String(val)}
                active={rir === val}
                onPress={() => {
                  onSetRir(rir === val ? undefined : val);
                  onClose();
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
      <ListRow
        icon={<Trash2 size={18} color={F.bad} />}
        title="Remove set"
        destructive
        separator={false}
        onPress={() => {
          onClose();
          onRemove();
        }}
      />
    </Sheet>
  );
}

/** Overflow options for the workout session. */
export function WorkoutMenuSheet({
  visible,
  onClose,
  paused,
  onToggleClock,
  onNote,
  onThought,
  onDelete,
}: {
  visible: boolean;
  onClose: () => void;
  paused: boolean;
  onToggleClock: () => void;
  onNote: () => void;
  onThought?: () => void;
  onDelete: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Workout options">
      <ListRow
        icon={<FileText size={18} color={F.mute} />}
        title="Workout note"
        onPress={() => {
          onClose();
          onNote();
        }}
      />
      {onThought ? (
        <ListRow
          icon={<Pencil size={18} color={F.mute} />}
          title="Log a thought (saves to Journal)"
          onPress={() => {
            onClose();
            onThought();
          }}
        />
      ) : null}
      <ListRow
        icon={paused ? <Play size={18} color={F.mute} /> : <Pause size={18} color={F.mute} />}
        title={paused ? "Resume clock" : "Pause clock"}
        onPress={() => {
          onClose();
          onToggleClock();
        }}
      />
      <ListRow
        icon={<Trash2 size={18} color={F.bad} />}
        title="Delete workout"
        destructive
        separator={false}
        onPress={() => {
          onClose();
          onDelete();
        }}
      />
    </Sheet>
  );
}

/** Overflow options for a plan day (rename, duplicate, reorder days, delete day). */
export function DayMenuSheet({
  visible,
  onClose,
  canMoveUp,
  canMoveDown,
  onRename,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  visible: boolean;
  onClose: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onRename?: () => void;
  onDuplicate?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDelete: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Day options">
      {onRename ? (
        <ListRow
          icon={<Pencil size={18} color={F.mute} />}
          title="Rename day"
          onPress={() => {
            onClose();
            onRename();
          }}
        />
      ) : null}
      {onDuplicate ? (
        <ListRow
          icon={<Copy size={18} color={F.mute} />}
          title="Duplicate day"
          onPress={() => {
            onClose();
            onDuplicate();
          }}
        />
      ) : null}
      {canMoveUp && onMoveUp ? (
        <ListRow
          icon={<ArrowUp size={18} color={F.mute} />}
          title="Move day up"
          onPress={() => {
            onClose();
            onMoveUp();
          }}
        />
      ) : null}
      {canMoveDown && onMoveDown ? (
        <ListRow
          icon={<ArrowDown size={18} color={F.mute} />}
          title="Move day down"
          onPress={() => {
            onClose();
            onMoveDown();
          }}
        />
      ) : null}
      <ListRow
        icon={<Trash2 size={18} color={F.bad} />}
        title="Delete day"
        destructive
        separator={false}
        onPress={() => {
          onClose();
          onDelete();
        }}
      />
    </Sheet>
  );
}

/** Information sheet explaining what a superset is. */
export function SupersetInfoSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="What's a superset?"
      footer={<Button label="Got it" onPress={onClose} />}
    >
      <Text style={s.bodyText}>
        Two exercises done back to back with no rest between them, then you rest.
        Pair opposite muscles (biceps and triceps, chest and back) to save time.
        In GymOS, link an exercise with the one below it; the rest timer starts
        after the second one.
      </Text>
    </Sheet>
  );
}

/** Overflow options for a plan exercise row. */
export function PlanExerciseMenuSheet({
  visible,
  onClose,
  isSuperset,
  canMoveUp,
  canMoveDown,
  isCustom,
  onSwap,
  onToggleSuperset,
  onMoveUp,
  onMoveDown,
  onRenameEverywhere,
  onSupersetInfo,
  onRemove,
}: {
  visible: boolean;
  onClose: () => void;
  isSuperset: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isCustom?: boolean;
  onSwap: () => void;
  onToggleSuperset: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRenameEverywhere?: () => void;
  onSupersetInfo?: () => void;
  onRemove: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Exercise options">
      <ListRow
        icon={<ArrowLeftRight size={18} color={F.mute} />}
        title="Swap exercise"
        onPress={() => {
          onClose();
          onSwap();
        }}
      />
      <ListRow
        icon={isSuperset ? <Unlink2 size={18} color={F.mute} /> : <Link2 size={18} color={F.mute} />}
        title={isSuperset ? "Unlink superset" : "Superset with next"}
        onPress={() => {
          onClose();
          onToggleSuperset();
        }}
      />
      {onSupersetInfo ? (
        <ListRow
          icon={<HelpCircle size={18} color={F.mute} />}
          title="What's a superset?"
          onPress={() => {
            onClose();
            onSupersetInfo();
          }}
        />
      ) : null}
      {canMoveUp && onMoveUp ? (
        <ListRow
          icon={<ArrowUp size={18} color={F.mute} />}
          title="Move up"
          onPress={() => {
            onClose();
            onMoveUp();
          }}
        />
      ) : null}
      {canMoveDown && onMoveDown ? (
        <ListRow
          icon={<ArrowDown size={18} color={F.mute} />}
          title="Move down"
          onPress={() => {
            onClose();
            onMoveDown();
          }}
        />
      ) : null}
      {isCustom && onRenameEverywhere ? (
        <ListRow
          icon={<Pencil size={18} color={F.mute} />}
          title="Rename everywhere"
          onPress={() => {
            onClose();
            onRenameEverywhere();
          }}
        />
      ) : null}
      <ListRow
        icon={<Trash2 size={18} color={F.bad} />}
        title="Remove"
        destructive
        separator={false}
        onPress={() => {
          onClose();
          onRemove();
        }}
      />
    </Sheet>
  );
}

/** Simple rename modal sheet. */
export function RenameSheet({
  visible,
  onClose,
  title,
  initial,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  initial: string;
  onSave: (name: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const [prevInitial, setPrevInitial] = useState(initial);

  if (prevInitial !== initial) {
    setPrevInitial(initial);
    setValue(initial);
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          label="Save"
          onPress={() => {
            if (value.trim()) onSave(value.trim());
            onClose();
          }}
        />
      }
    >
      <Field
        placeholder="Name"
        value={value}
        onChangeText={setValue}
        autoFocus
      />
    </Sheet>
  );
}

const CALENDAR_WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function TodayMenuSheet({
  visible,
  onClose,
  hasFinishedWorkout,
  onAddAnotherWorkout,
  onOpenCalendar,
  onLogCardio,
}: {
  visible: boolean;
  onClose: () => void;
  hasFinishedWorkout: boolean;
  onAddAnotherWorkout: () => void;
  onOpenCalendar: () => void;
  onLogCardio: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Workout options">
      {hasFinishedWorkout ? (
        <ListRow
          icon={<Plus size={18} color={F.mute} />}
          title="Add another workout"
          onPress={() => {
            onClose();
            onAddAnotherWorkout();
          }}
        />
      ) : null}
      <ListRow
        icon={<Calendar size={18} color={F.mute} />}
        title="Workout calendar"
        onPress={() => {
          onClose();
          onOpenCalendar();
        }}
      />
      <ListRow
        icon={<Flame size={18} color={F.mute} />}
        title="Log cardio"
        separator={false}
        onPress={() => {
          onClose();
          onLogCardio();
        }}
      />
    </Sheet>
  );
}

function CalendarCellView({
  cell,
  index,
  isInspected,
  onPress,
}: {
  cell: MonthCell;
  index: number;
  isInspected: boolean;
  onPress: () => void;
}) {
  const ringScale = useRef(new Animated.Value(isInspected ? 1 : 0.85)).current;
  const dotOpacity = useRef(
    new Animated.Value(process.env.NODE_ENV === "test" ? 1 : 0),
  ).current;

  useEffect(() => {
    if (isInspected) {
      if (process.env.NODE_ENV === "test") {
        ringScale.setValue(1);
        return;
      }
      ringScale.setValue(0.85);
      Animated.spring(ringScale, {
        toValue: 1,
        damping: 14,
        stiffness: 240,
        useNativeDriver: true,
      }).start();
    }
  }, [isInspected, ringScale]);

  useEffect(() => {
    if (process.env.NODE_ENV === "test") return;
    const delay = index * 20;
    const timer = setTimeout(() => {
      Animated.timing(dotOpacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();
    }, delay);
    return () => clearTimeout(timer);
  }, [index, dotOpacity]);

  return (
    <View style={s.calCellWrapper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Day ${cell.dayNumber}`}
        onPress={onPress}
        style={[
          s.calCell,
          !cell.isCurrentMonth && s.calCellFaded,
          cell.isToday && s.calCellToday,
          isInspected && s.calCellInspected,
        ]}
      >
        <Animated.View
          style={[
            s.calCellContent,
            isInspected && { transform: [{ scale: ringScale }] },
          ]}
        >
          <Text
            style={[
              s.calCellNum,
              !cell.isCurrentMonth && s.calCellNumFaded,
              cell.isToday && s.calCellNumToday,
              isInspected && s.calCellNumInspected,
            ]}
          >
            {cell.dayNumber}
          </Text>
          <Animated.View style={[s.calDotsRow, { opacity: dotOpacity }]}>
            {cell.hasStrength ? <View style={s.calStrengthDot} /> : null}
            {cell.hasCardio ? <View style={s.calCardioDot} /> : null}
          </Animated.View>
        </Animated.View>
      </Pressable>
    </View>
  );
}

export function CalendarSheet({
  visible,
  onClose,
  summaryMap,
  todayKey,
  selectedKey,
  plan,
  sessions,
  onSelectDate,
  onStartPastWorkout,
}: {
  visible: boolean;
  onClose: () => void;
  summaryMap: Map<string, CalendarDaySummary>;
  todayKey: string;
  selectedKey: string;
  plan?: Plan;
  sessions: readonly WorkoutSession[];
  onSelectDate: (key: string) => void;
  onStartPastWorkout: (key: string) => void;
}) {
  const initialDate = dateFromKey(selectedKey || todayKey);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [inspectedKey, setInspectedKey] = useState<string | null>(selectedKey);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const monthDir = useRef<1 | -1>(1);

  const prevMonth = () => {
    monthDir.current = -1;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    monthDir.current = 1;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  useEffect(() => {
    if (process.env.NODE_ENV === "test") return;
    slideAnim.setValue(monthDir.current * 30);
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [viewYear, viewMonth, slideAnim]);

  const grid = useMemo(
    () => getMonthGrid(viewYear, viewMonth, summaryMap, todayKey),
    [viewYear, viewMonth, summaryMap, todayKey],
  );

  const stats = useMemo(
    () => getMonthStats(viewYear, viewMonth, summaryMap),
    [viewYear, viewMonth, summaryMap],
  );

  const monthTitle = `${MONTH_NAMES[viewMonth]} ${viewYear}`;
  const inspectedSummary = inspectedKey ? summaryMap.get(inspectedKey) : null;
  const isFuture = inspectedKey ? inspectedKey > todayKey : false;
  const futurePlanned = isFuture && plan ? dayFor(plan, inspectedKey!, todayKey, sessions) : null;
  const inspectedHasData = !!(inspectedSummary?.hasStrength || inspectedSummary?.hasCardio);

  return (
    <Sheet visible={visible} onClose={onClose} title="Workout Calendar">
      {/* Month activity summary */}
      <View style={s.calStatsRow}>
        <View style={s.calStat}>
          <Text style={s.calStatVal}>{stats.workoutsThisMonth}</Text>
          <Text style={s.calStatLabel}>Workouts</Text>
        </View>
        <View style={s.calStat}>
          <Text style={s.calStatVal}>{stats.cardioThisMonth}</Text>
          <Text style={s.calStatLabel}>Cardio</Text>
        </View>
        <View style={s.calStat}>
          <Text style={s.calStatVal}>{stats.workoutsThisMonth + stats.cardioThisMonth}</Text>
          <Text style={s.calStatLabel}>Active days</Text>
        </View>
      </View>

      {/* Month header & navigation */}
      <View style={s.calNavRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          hitSlop={8}
          onPress={prevMonth}
          style={s.calNavBtn}
        >
          <ChevronLeft size={20} color={F.ink} />
        </Pressable>
        <Text style={s.calMonthTitle}>{monthTitle}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          hitSlop={8}
          onPress={nextMonth}
          style={s.calNavBtn}
        >
          <ChevronRight size={20} color={F.ink} />
        </Pressable>
      </View>

      {/* Monday-first weekday headers */}
      <View style={s.calWeekdaysRow}>
        {CALENDAR_WEEKDAYS.map((wd) => (
          <Text key={wd} style={s.calWeekdayLabel}>
            {wd}
          </Text>
        ))}
      </View>

      {/* Month grid */}
      <Animated.View
        style={[
          s.calGrid,
          { transform: [{ translateX: slideAnim }] },
        ]}
      >
        {grid.map((cell, index) => (
          <CalendarCellView
            key={cell.key}
            cell={cell}
            index={index}
            isInspected={cell.key === inspectedKey}
            onPress={() => {
              setInspectedKey(cell.key);
              if (cell.key <= todayKey && (cell.hasStrength || cell.hasCardio)) {
                onSelectDate(cell.key);
                onClose();
              }
            }}
          />
        ))}
      </Animated.View>

      {/* Day inspection panel */}
      {inspectedKey ? (
        <View style={s.calInspectPanel}>
          <Text style={s.calInspectDate}>{inspectedKey}</Text>
          {isFuture ? (
            <Text style={s.calInspectMeta}>
              {futurePlanned ? `Planned: ${displayName(futurePlanned.name)}` : "Rest day"}
            </Text>
          ) : inspectedHasData ? (
            <View style={s.calInspectActions}>
              <Text style={s.calInspectMeta}>
                {inspectedSummary?.hasStrength ? plural(inspectedSummary.sessions.length, "workout") : ""}
                {inspectedSummary?.hasStrength && inspectedSummary?.hasCardio ? " · " : ""}
                {inspectedSummary?.hasCardio ? plural(inspectedSummary.cardio.length, "cardio session") : ""}
              </Text>
              <Button
                label="View day"
                onPress={() => {
                  onSelectDate(inspectedKey);
                  onClose();
                }}
              />
            </View>
          ) : (
            <View style={s.calInspectActions}>
              <Text style={s.calInspectMeta}>Nothing logged on this day</Text>
              <Button
                label="Log past workout"
                onPress={() => {
                  onStartPastWorkout(inspectedKey);
                  onClose();
                }}
              />
            </View>
          )}
        </View>
      ) : null}
    </Sheet>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  horizontalTabs: {
    paddingVertical: 4,
    gap: 16,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  textTab: {
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  textTabActive: {
    borderBottomColor: Q.color.ink,
  },
  textTabText: {
    fontSize: 14,
    color: Q.color.mute,
  },
  textTabTextActive: {
    color: Q.color.ink,
    fontWeight: "600",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: F.line,
    gap: 12,
  },
  pressed: { opacity: 0.6 },
  rowName: { color: F.ink, fontSize: 15, flexShrink: 1 },
  rowMeta: { color: F.mute, fontSize: 13 },
  empty: { color: F.mute, fontSize: 14, paddingVertical: 16 },
  create: { marginTop: 16 },
  subMusclesBlock: { marginVertical: 4 },
  dupWarning: {
    backgroundColor: F.card2,
    borderWidth: 1,
    borderColor: F.line,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  dupText: { color: F.ink, fontSize: 14 },
  dupLink: { color: F.acc, fontWeight: "600", textDecorationLine: "underline" },
  note: { minHeight: 96, textAlignVertical: "top" },
  big: { color: F.ink, fontSize: 34, fontWeight: "300" },
  plates: { marginTop: 16 },
  plate: {
    minWidth: 44,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: F.card2,
    alignItems: "center",
  },
  plateText: { color: F.ink, fontWeight: "600" },
  actions: { gap: 8, marginTop: 16, marginBottom: 8 },
  stats: { flexDirection: "row", gap: 12, marginBottom: 12 },
  stat: { flex: 1 },
  statValue: { color: F.ink, fontSize: 24, fontWeight: "300" },
  pr: { color: F.acc, fontSize: 14, fontWeight: "600" },
  bodyText: { color: F.mute, fontSize: 14, lineHeight: 22 },
  calStatsRow: { flexDirection: "row", gap: 12, marginBottom: 16 },
  calStat: {
    flex: 1,
    backgroundColor: F.card2,
    padding: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  calStatVal: { color: F.ink, fontSize: 18, fontWeight: "600" },
  calStatLabel: { color: F.mute, fontSize: 12, marginTop: 2 },
  calNavRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  calNavBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: F.card2,
  },
  calMonthTitle: { color: F.ink, fontSize: 16, fontWeight: "600" },
  calWeekdaysRow: {
    flexDirection: "row",
    marginBottom: 8,
  },
  calWeekdayLabel: {
    width: "14.2857%",
    textAlign: "center",
    color: F.dim,
    fontSize: 12,
    fontWeight: "600",
  },
  calGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  calCellWrapper: {
    width: "14.2857%",
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  calCell: {
    width: "100%",
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: F.card,
  },
  calCellFaded: { opacity: 0.3 },
  calCellToday: { borderWidth: 1, borderColor: F.acc },
  calCellInspected: { backgroundColor: alpha(Q.accent.brass, 0.2) },
  calCellNum: { color: F.ink, fontSize: 13, fontWeight: "500" },
  calCellNumFaded: { color: F.dim },
  calCellNumToday: { color: F.acc, fontWeight: "700" },
  calCellNumInspected: { color: F.acc, fontWeight: "700" },
  calDotsRow: { flexDirection: "row", gap: 3, marginTop: 3, minHeight: 6 },
  calStrengthDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: F.acc,
  },
  calCardioDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: Q.accent.cyan,
  },
  calInspectPanel: {
    marginTop: 16,
    padding: 14,
    borderRadius: 14,
    backgroundColor: F.card2,
    borderWidth: 1,
    borderColor: F.line,
    gap: 8,
  },
  calInspectDate: { color: F.ink, fontSize: 15, fontWeight: "600" },
  calInspectMeta: { color: F.mute, fontSize: 13 },
  calInspectActions: { gap: 10 },
  summaryHeaderRow: { alignItems: "center", marginBottom: 12 },
  calCellContent: { alignItems: "center", justifyContent: "center" },
  summaryStatsList: {
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    marginTop: 8,
  },
  summaryStatRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  summaryStatLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  summaryStatValue: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  summaryPrRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  summaryPrLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  prDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Q.accent.ember,
  },
  prText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  sectionTitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginBottom: 4,
  },
});
