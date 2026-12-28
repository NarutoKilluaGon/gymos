import { Sheet } from "@/components/ds/sheet";
import { Star } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { GymCard } from "@/components/ui/gym-card";
import { GymColors, Radius, Spacing, Typography } from "@/constants/theme";
import { isMeasurementDate } from "@/services/measurement-values";
import { Q } from "@/constants/quiet";
import { deriveGoalType, saveNorthStar } from "@/storage/repositories/north-star";
import { getLatestMeasurement } from "@/storage/repositories/measurements";
import { getLengthUnit, getWeightUnit } from "@/storage/repositories/preferences";
import type {
  GoalDirection,
  MeasurementType,
  MeasurementUnit,
  NorthStar,
} from "@/types/gymos";
import { showToast } from "@/utils/toast";

/**
 * The North Star editor.
 *
 * Two exports, one form: `NorthStarSetupCard` is the empty-state card on
 * Home (its button opens the same sheet), and `NorthStarEditorSheet` is
 * the editor used once a goal exists — so an existing goal is editable,
 * which it previously was not.
 *
 * What the form writes is what the rest of the app can read:
 * `metric` (a real MeasurementType), `targetValue`, `unit` (the field the
 * normaliser keeps — not the old `targetUnit`), `direction`, `goalType`
 * and a `baseline` captured from the latest reading, so progress on
 * Compass and Insights is computed from where the goal started.
 */

type TrackableMetric = Extract<
  MeasurementType,
  "weight" | "waist" | "chest" | "biceps" | "thigh"
>;

const METRIC_OPTIONS: { id: TrackableMetric; label: string }[] = [
  { id: "weight", label: "Weight" },
  { id: "waist", label: "Waist" },
  { id: "chest", label: "Chest" },
  { id: "biceps", label: "Biceps" },
  { id: "thigh", label: "Thigh" },
];

const EXAMPLE_GOALS: {
  label: string;
  title: string;
  metric: TrackableMetric;
  value: number;
  direction: GoalDirection;
  mass: boolean;
}[] = [
  { label: "Waist 23 in", title: "Waist 23 in", metric: "waist", value: 23, direction: "down", mass: false },
  { label: "Biceps 18 in", title: "Biceps 18 in", metric: "biceps", value: 18, direction: "up", mass: false },
  { label: "Weight 68 kg", title: "Weight 68 kg", metric: "weight", value: 68, direction: "down", mass: true },
];

/** Default reading direction per metric: traits are usually grown, waist is usually trimmed. */
const DEFAULT_DIRECTION: Record<TrackableMetric, GoalDirection> = {
  weight: "down",
  waist: "down",
  chest: "up",
  biceps: "up",
  thigh: "up",
};

function unitForMetric(
  metric: TrackableMetric,
  weightUnit: MeasurementUnit,
  lengthUnit: MeasurementUnit,
): MeasurementUnit {
  return metric === "weight" ? weightUnit : lengthUnit;
}

function unitLabel(unit: MeasurementUnit): string {
  return unit;
}

type FormProps = {
  initial?: NorthStar | null;
  onSaved: (northStar: NorthStar) => void;
};

function NorthStarForm({ initial, onSaved }: FormProps) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [why, setWhy] = useState(initial?.why ?? "");
  const [tracking, setTracking] = useState(Boolean(initial?.metric));
  const [structuredKind, setStructuredKind] = useState<"lift" | "custom" | null>(initial?.structuredMetric?.kind === "measurement" ? null : initial?.structuredMetric?.kind ?? null);
  const [structuredKey, setStructuredKey] = useState(initial?.structuredMetric?.key ?? "");
  const [structuredUnit, setStructuredUnit] = useState(initial?.structuredMetric?.unit ?? "kg");
  const [structuredTarget, setStructuredTarget] = useState(String(initial?.structuredMetric?.targetValue ?? ""));
  const [by, setBy] = useState(initial?.by ?? "");
  const [metric, setMetric] = useState<TrackableMetric>(
    (initial?.metric as TrackableMetric) ?? "weight",
  );
  const [direction, setDirection] = useState<GoalDirection>(
    initial?.direction ?? DEFAULT_DIRECTION[(initial?.metric as TrackableMetric) ?? "weight"],
  );
  const [targetValue, setTargetValue] = useState(
    initial?.targetValue !== undefined ? String(initial.targetValue) : "",
  );
  const [weightUnit, setWeightUnit] = useState<MeasurementUnit>("kg");
  const [lengthUnit, setLengthUnit] = useState<MeasurementUnit>("in");
  const [baseline, setBaseline] = useState<number | null>(initial?.baseline ?? null);
  const [baselineLoaded, setBaselineLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The user's own units, so the goal is written in the same unit their
  // readings are stored in.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const [w, l] = await Promise.all([getWeightUnit(), getLengthUnit()]);
        if (cancelled) return;
        setWeightUnit(w);
        setLengthUnit(l);
      } catch {
        // Preferences are best-effort; the defaults above are fine.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Starting point for progress. Re-read whenever the metric changes so the
  // baseline is a real reading, not a guess.
  // Read the starting point outside the render pass. State is only set
  // from the resolved callbacks (never synchronously inside the effect),
  // and a metric switch cancels the previous request so a slow read can
  // not overwrite the newer metric's baseline. `baselineLoaded` is reset
  // by the handlers that change the metric, not by the effect.
  useEffect(() => {
    if (!tracking) return;

    let cancelled = false;

    getLatestMeasurement(metric)
      .then((latest) => {
        if (!cancelled) setBaseline(initial?.metric === metric && initial.baseline !== undefined ? initial.baseline : latest?.value ?? null);
      })
      .catch(() => {
        if (!cancelled) setBaseline(null);
      })
      .finally(() => {
        if (!cancelled) setBaselineLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [tracking, metric, initial?.metric, initial?.baseline]);

  const unit = unitForMetric(metric, weightUnit, lengthUnit);

  function applyExample(example: (typeof EXAMPLE_GOALS)[number]) {
    setTitle(example.title);
    setWhy((current) =>
      current.trim() ? current : `Feel good about ${example.title.toLowerCase()}`,
    );
    setTracking(true);
    setStructuredKind(null);
    setMetric(example.metric);
    setBaselineLoaded(false);
    setDirection(example.direction);
    setTargetValue(String(example.value));
    setError(null);
  }

  async function handleSave() {
    if (saving) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Give your North Star a name");
      return;
    }

    const parsedTarget = Number.parseFloat(targetValue);
    if (tracking) {
      if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
        setError(`Enter a target ${unit} above zero`);
        return;
      }
    }

    if (by && !isMeasurementDate(by)) { setError("Use a valid date in YYYY-MM-DD format."); return; }
    if (structuredKind && (!structuredKey.trim() || !structuredUnit.trim() || !Number.isFinite(Number(structuredTarget)) || Number(structuredTarget) <= 0)) {
      setError("Add a metric, unit and target above zero."); return;
    }
    setSaving(true);
    setError(null);

    try {
      const next: NorthStar = {
        title: trimmedTitle,
        why: why.trim(),
        lastChangedAt: new Date().toISOString(),
        ...(by ? { by } : {}),
        ...(structuredKind ? { structuredMetric: { kind: structuredKind, key: structuredKey.trim(), unit: structuredUnit.trim(), targetValue: Number(structuredTarget) } } : {}),
        ...(tracking
          ? {
              metric,
              targetValue: parsedTarget,
              unit,
              direction,
              goalType: deriveGoalType(direction, metric),
              // The reading it started from, when there is one.
              ...(baseline !== null ? { baseline } : {}),
            }
          : {}),
      };

      const saved = await saveNorthStar(next);
      onSaved(saved);
      showToast("North Star saved", "success");
    } catch {
      setError("Couldn't save your North Star");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={styles.formScroll}
      contentContainerStyle={styles.formContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.inputLabel}>What are you working toward?</Text>

      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Your North Star"
        placeholderTextColor={GymColors.text.tertiary}
        style={styles.input}
        accessibilityLabel="North Star title"
      />

      <Text style={styles.inputLabel}>Examples</Text>

      <View style={styles.examplesRow}>
        {EXAMPLE_GOALS.map((example) => (
          <Pressable
            key={example.label}
            accessibilityRole="button"
            accessibilityLabel={`Example: ${example.label}`}
            onPress={() => applyExample(example)}
            style={styles.exampleChip}
          >
            <Text style={styles.exampleChipText}>{example.label}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.inputLabel}>Tracking</Text>

      <View style={styles.chipRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Track a measurement"
          accessibilityState={{ selected: tracking }}
          onPress={() => {
            setTracking(true);
    setStructuredKind(null);
            setBaselineLoaded(false);
          }}
          style={[styles.chip, tracking && styles.chipSelected]}
        >
          <Text style={[styles.chipText, tracking && styles.chipTextSelected]}>
            Track a measurement
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Just a goal"
          accessibilityState={{ selected: !tracking }}
          onPress={() => {
            setTracking(false);
            setStructuredKind(null);
            setError(null);
          }}
          style={[styles.chip, !tracking && styles.chipSelected]}
        >
          <Text style={[styles.chipText, !tracking && styles.chipTextSelected]}>
            Just a goal
          </Text>
        </Pressable>
      </View>

      {tracking ? (
        <>
          <View style={styles.chipRow}>
            {METRIC_OPTIONS.map((option) => {
              const selected = metric === option.id;

              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setMetric(option.id);
                    setBaselineLoaded(false);
                    setDirection(DEFAULT_DIRECTION[option.id]);
                    setError(null);
                  }}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.chipRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Lower it"
              accessibilityState={{ selected: direction === "down" }}
              onPress={() => setDirection("down")}
              style={[styles.chip, direction === "down" && styles.chipSelected]}
            >
              <Text style={[styles.chipText, direction === "down" && styles.chipTextSelected]}>
                Lower it
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Higher"
              accessibilityState={{ selected: direction === "up" }}
              onPress={() => setDirection("up")}
              style={[styles.chip, direction === "up" && styles.chipSelected]}
            >
              <Text style={[styles.chipText, direction === "up" && styles.chipTextSelected]}>
                Higher
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hold steady"
              accessibilityState={{ selected: direction === "maintain" }}
              onPress={() => setDirection("maintain")}
              style={[styles.chip, direction === "maintain" && styles.chipSelected]}
            >
              <Text style={[styles.chipText, direction === "maintain" && styles.chipTextSelected]}>
                Hold steady
              </Text>
            </Pressable>
          </View>

          <Text style={styles.inputLabel}>Target</Text>

          <View style={styles.targetRow}>
            <TextInput
              value={targetValue}
              onChangeText={setTargetValue}
              placeholder="0"
              placeholderTextColor={GymColors.text.tertiary}
              keyboardType="decimal-pad"
              style={[styles.input, styles.targetInput]}
              accessibilityLabel="Target value"
            />
            <Text style={styles.targetUnit}>{unitLabel(unit)}</Text>
          </View>

          {baselineLoaded && baseline !== null ? (
            <Text style={styles.baselineLine}>
              Starting from {baseline} {unit} — your latest reading.
            </Text>
          ) : null}

          {baselineLoaded && baseline === null ? (
            <Text style={styles.baselineLine}>
              No {metric} logged yet. Progress starts from your first reading.
            </Text>
          ) : null}
        </>
      ) : null}

      <View style={styles.chipRow}>
        {(["lift", "custom"] as const).map((kind) => <Pressable key={kind} accessibilityRole="button" accessibilityLabel={`Track ${kind}`} style={styles.chip} onPress={() => { setTracking(false); setStructuredKind(kind); }}>
          <Text style={styles.chipText}>{kind === "lift" ? "Lift" : "Custom metric"}</Text>
        </Pressable>)}
      </View>
      {structuredKind ? <>
        <TextInput accessibilityLabel="Metric name or lift" placeholder="Metric name or lift" value={structuredKey} onChangeText={setStructuredKey} style={styles.input} />
        <TextInput accessibilityLabel="Metric target" placeholder="Target" value={structuredTarget} onChangeText={setStructuredTarget} keyboardType="decimal-pad" style={styles.input} />
        <TextInput accessibilityLabel="Metric unit" placeholder="Unit" value={structuredUnit} onChangeText={setStructuredUnit} style={styles.input} />
      </> : null}
      <Text style={styles.inputLabel}>By date (optional)</Text>
      <TextInput accessibilityLabel="By date" placeholder="YYYY-MM-DD" value={by} onChangeText={setBy} style={styles.input} />

      <Text style={styles.inputLabel}>Why does this matter? (optional)</Text>

      <TextInput
        value={why}
        onChangeText={setWhy}
        placeholder="Why you're pursuing this"
        placeholderTextColor={GymColors.text.tertiary}
        multiline
        style={[styles.input, styles.whyInput]}
        accessibilityLabel="Why this matters"
      />

      <Text style={styles.warning}>
        Your North Star is meant to be steady. Change it when the goal really
        changes, not when a single day goes badly.
      </Text>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable
        onPress={handleSave}
        disabled={saving}
        accessibilityRole="button"
        accessibilityLabel={initial ? "Save North Star" : "Set North Star"}
        style={[styles.saveButton, saving && styles.saveButtonDisabled]}
      >
        <Text style={styles.saveButtonText}>
          {saving ? "Saving…" : initial ? "Save North Star" : "Set North Star"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

type NorthStarSetupCardProps = {
  onCreated: (northStar: NorthStar) => void;
  /** Controlled sheet visibility (the Home hero opens the same sheet). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function NorthStarSetupCard({
  onCreated,
  open,
  onOpenChange,
}: NorthStarSetupCardProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);

  const isControlled = open !== undefined;
  const sheetOpen = isControlled ? Boolean(open) : uncontrolledOpen;

  const setSheetOpen = (next: boolean) => {
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  return (
    <>
      <GymCard style={styles.card}>
        <View style={styles.eyebrowRow}>
          <Star size={12} color={Q.color.starGold} fill={Q.color.starGold} />
          <Text style={styles.eyebrow}>NORTH STAR</Text>
        </View>

        <Text style={styles.title}>Set your North Star</Text>

        <Text style={styles.message}>
          Define the direction every decision pulls toward.
        </Text>

        <Pressable
          onPress={() => setSheetOpen(true)}
          style={styles.button}
          accessibilityRole="button"
          accessibilityLabel="Set your North Star"
        >
          <Text style={styles.buttonText}>Set your North Star</Text>
        </Pressable>
      </GymCard>

      <NorthStarSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={(northStar) => {
          setSheetOpen(false);
          onCreated(northStar);
        }}
      />
    </>
  );
}

type NorthStarEditorSheetProps = {
  visible: boolean;
  initial: NorthStar;
  onSaved: (northStar: NorthStar) => void;
  onClose: () => void;
};

/** Edit an existing goal. Opened from the Home hero. */
export function NorthStarEditorSheet({
  visible,
  initial,
  onSaved,
  onClose,
}: NorthStarEditorSheetProps) {
  return (
    <NorthStarSheet
      visible={visible}
      initial={initial}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function NorthStarSheet({
  visible,
  initial,
  onSaved,
  onClose,
}: {
  visible: boolean;
  initial?: NorthStar | null;
  onSaved: (northStar: NorthStar) => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={initial ? "Your North Star" : "Set your North Star"} scroll={false}>
      {visible ? <NorthStarForm initial={initial ?? null} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: Spacing.two,
  },

  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: Spacing.one,
  },

  eyebrow: {
    color: Q.accent.brass,
    fontSize: Typography.caption,
    fontWeight: "700",
    letterSpacing: 0.5,
  },

  title: {
    color: GymColors.text.primary,
    fontSize: Typography.h2,
    fontWeight: "600",
  },

  message: {
    color: GymColors.text.secondary,
    fontSize: Typography.body,
    lineHeight: 22,
    marginTop: Spacing.one,
  },

  button: {
    marginTop: Spacing.three,
    alignSelf: "flex-start",
    backgroundColor: GymColors.semantic.accent,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },

  buttonText: {
    color: GymColors.background.primary,
    fontSize: Typography.caption,
    fontWeight: "700",
  },

  modal: {
    flex: 1,
    justifyContent: "flex-end",
  },

  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },

  sheet: {
    backgroundColor: GymColors.background.surface,
    borderTopLeftRadius: Radius.extraLarge,
    borderTopRightRadius: Radius.extraLarge,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.five,
    maxHeight: "88%",
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.three,
  },

  sheetTitle: {
    color: GymColors.text.primary,
    fontSize: Typography.h2,
    fontWeight: "600",
  },

  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  formScroll: {
    flexGrow: 0,
  },

  formContent: {
    paddingBottom: Spacing.two,
  },

  inputLabel: {
    color: GymColors.text.secondary,
    fontSize: Typography.caption,
    marginBottom: Spacing.one,
    marginTop: Spacing.two,
  },

  input: {
    backgroundColor: GymColors.background.card,
    color: GymColors.text.primary,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: Typography.body,
  },

  whyInput: {
    minHeight: 80,
    textAlignVertical: "top",
  },

  examplesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  exampleChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Q.color.line,
    backgroundColor: GymColors.background.card,
  },

  exampleChipText: {
    color: GymColors.text.secondary,
    fontSize: Typography.caption,
  },

  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: Spacing.one,
  },

  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Q.color.line,
    backgroundColor: GymColors.background.card,
  },

  chipSelected: {
    borderColor: Q.accent.brass,
    backgroundColor: Q.color.warmGoldBg,
  },

  chipText: {
    color: GymColors.text.secondary,
    fontSize: Typography.caption,
  },

  chipTextSelected: {
    color: GymColors.text.primary,
    fontWeight: "600",
  },

  targetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },

  targetInput: {
    flex: 1,
    fontVariant: ["tabular-nums"],
  },

  targetUnit: {
    color: GymColors.text.secondary,
    fontSize: Typography.body,
  },

  baselineLine: {
    color: GymColors.text.tertiary,
    fontSize: Typography.caption,
    marginTop: Spacing.two,
  },

  warning: {
    color: GymColors.text.tertiary,
    fontSize: Typography.caption,
    lineHeight: 18,
    marginTop: Spacing.three,
  },

  errorText: {
    color: Q.accent.red,
    fontSize: Typography.caption,
    marginTop: Spacing.two,
  },

  saveButton: {
    marginTop: Spacing.three,
    backgroundColor: GymColors.semantic.accent,
    paddingVertical: Spacing.three,
    borderRadius: Radius.medium,
    alignItems: "center",
  },

  saveButtonDisabled: {
    opacity: 0.45,
  },

  saveButtonText: {
    color: GymColors.background.primary,
    fontSize: Typography.body,
    fontWeight: "700",
  },
});
