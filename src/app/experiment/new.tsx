import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { Screen } from "@/components/ds/screen";
import { Q } from "@/constants/quiet";
import {
  DEFAULT_WATCH_FOR_TARGET,
  EXPERIMENTABLE_TARGETS,
  MEASURE_LABELS,
  minimumDaysForWatch,
  validateExperimentValue,
} from "@/services/experiments/verdict";
import { getEffectiveTarget } from "@/services/targets";
import { startExperiment } from "@/storage/repositories/experiments";
import { getLatestMeasurement } from "@/storage/repositories/measurements";
import type {
  ExperimentTargetKey,
  MeasureKey,
  TargetKey,
} from "@/types/experiments";
import { getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

const WATCH_CHOICES: readonly MeasureKey[] = [
  "sessionVolume",
  "strength1rm",
  "waist",
  "weight",
  "sleepDuration",
  "mood",
  "energy",
];

function targetLabel(key: ExperimentTargetKey): string {
  switch (key) {
    case "trainingDays":
      return "Training days";
    case "protein":
      return "Protein";
    case "steps":
      return "Steps";
    case "water":
      return "Water";
    case "sleep":
      return "Sleep";
    case "supplement":
      return "Supplement";
  }
}

function accentFor(key: ExperimentTargetKey): string {
  switch (key) {
    case "protein":
      return Q.accent.sage;
    case "steps":
      return Q.accent.periwinkle;
    case "water":
      return Q.accent.cyan;
    case "sleep":
      return Q.accent.orchid;
    case "trainingDays":
      return Q.accent.ember;
    case "supplement":
      return Q.accent.sand;
  }
}

export default function NewExperimentScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ target?: string; watch?: string; days?: string }>();

  const initialTarget: ExperimentTargetKey = EXPERIMENTABLE_TARGETS.includes(
    params.target as ExperimentTargetKey,
  )
    ? (params.target as ExperimentTargetKey)
    : "protein";

  const [targetKey, setTargetKey] = useState<ExperimentTargetKey>(initialTarget);
  const [currentValue, setCurrentValue] = useState<number | string>(120);
  const [unit, setUnit] = useState<string>("g");
  const [trialInput, setTrialInput] = useState("100");
  const [watch, setWatch] = useState<MeasureKey[]>(() => {
    if (params.watch && WATCH_CHOICES.includes(params.watch as MeasureKey)) {
      return [params.watch as MeasureKey];
    }
    return DEFAULT_WATCH_FOR_TARGET[initialTarget];
  });
  const minInfo = minimumDaysForWatch(watch);
  const [days, setDays] = useState<number>(() => {
    const parsed = Number(params.days);
    return Number.isFinite(parsed) && parsed >= minInfo.days ? Math.round(parsed) : minInfo.days;
  });
  const [hypothesis, setHypothesis] = useState("");
  const [bodyWeightKg, setBodyWeightKg] = useState<number | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const bw = await getLatestMeasurement("weight");
        if (active && bw) {
          setBodyWeightKg(bw.unit === "lb" ? bw.value * 0.45359237 : bw.value);
        }
        if (targetKey !== "supplement") {
          const t = await getEffectiveTarget(targetKey as TargetKey);
          if (!active) return;
          const base = t.pausedValue ?? t.value;
          setCurrentValue(base);
          setUnit(t.unit);
          setTrialInput(String(base));
        } else {
          setCurrentValue("Daily");
          setUnit("");
          setTrialInput("Daily");
        }
      } catch {
        // Keep safe defaults
      }
    })();
    return () => {
      active = false;
    };
  }, [targetKey]);

  const toggleWatch = (m: MeasureKey) => {
    setWatch((prev) => {
      let next: MeasureKey[];
      if (prev.includes(m)) {
        next = prev.length > 1 ? prev.filter((x) => x !== m) : prev;
      } else {
        next = prev.length >= 2 ? [prev[1]!, m] : [...prev, m];
      }
      const nextMin = minimumDaysForWatch(next).days;
      setDays((d) => Math.max(d, nextMin));
      return next;
    });
  };

  const handleStart = async () => {
    if (submitting) return;
    setError(null);
    const trialVal =
      targetKey === "supplement" ? trialInput.trim() || "Daily" : Number(trialInput);

    if (targetKey !== "supplement") {
      const check = validateExperimentValue({
        targetKey,
        value: trialVal as number,
        bodyWeightKg,
      });
      if (!check.ok) {
        setError(check.error ?? "Invalid value.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const { overlapWarning } = await startExperiment({
        targetKey,
        from: currentValue,
        to: trialVal,
        startedOn: getTodayKey(),
        plannedDays: Math.max(minInfo.days, days),
        watch,
        hypothesis: hypothesis.trim() || undefined,
      });
      if (overlapWarning) {
        showToast(overlapWarning);
      } else {
        showToast("Experiment started", "success");
      }
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start experiment.");
    } finally {
      setSubmitting(false);
    }
  };

  const accent = accentFor(targetKey);

  return (
    <Screen contentContainerStyle={styles.content}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => router.back()}
        style={styles.backRow}
        hitSlop={8}
      >
        <ChevronLeft size={18} color={Q.color.mute} />
        <Text style={styles.mute}>Back</Text>
      </Pressable>

      <Text style={styles.title}>Test a change</Text>

      <View style={styles.section}>
        <Text style={styles.label}>Target</Text>
        <View style={styles.chipRow}>
          {EXPERIMENTABLE_TARGETS.map((k) => {
            const active = k === targetKey;
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setTargetKey(k);
                  const suggested = DEFAULT_WATCH_FOR_TARGET[k];
                  setWatch(suggested);
                  setDays(minimumDaysForWatch(suggested).days);
                  setError(null);
                }}
                style={[
                  styles.chip,
                  active && { borderColor: accentFor(k), backgroundColor: Q.color.surface2 },
                ]}
              >
                <Text style={[styles.chipText, active && { color: accentFor(k) }]}>
                  {targetLabel(k)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>{`Try (${unit || "value"})`}</Text>
        <TextInput
          value={trialInput}
          onChangeText={setTrialInput}
          keyboardType={targetKey === "supplement" ? "default" : "decimal-pad"}
          style={styles.input}
          placeholderTextColor={Q.color.mute}
          accessibilityLabel="Trial value"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Watch (pick 1 or 2)</Text>
        <View style={styles.chipRow}>
          {WATCH_CHOICES.map((m) => {
            const active = watch.includes(m);
            return (
              <Pressable
                key={m}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => toggleWatch(m)}
                style={[
                  styles.chip,
                  active && { borderColor: accent, backgroundColor: Q.color.surface2 },
                ]}
              >
                <Text style={[styles.chipText, active && { color: accent }]}>
                  {MEASURE_LABELS[m]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>{`For (${days} days)`}</Text>
        <Text style={styles.mute}>{minInfo.reason}</Text>
        <View style={styles.chipRow}>
          {[14, 21, 28, 42]
            .filter((d) => d >= minInfo.days)
            .map((d) => {
              const active = days === d;
              return (
                <Pressable
                  key={d}
                  accessibilityRole="button"
                  onPress={() => setDays(d)}
                  style={[
                    styles.chip,
                    active && { borderColor: accent, backgroundColor: Q.color.surface2 },
                  ]}
                >
                  <Text style={[styles.chipText, active && { color: accent }]}>
                    {`${d} days`}
                  </Text>
                </Pressable>
              );
            })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Hypothesis (optional)</Text>
        <TextInput
          value={hypothesis}
          onChangeText={setHypothesis}
          placeholder="What do you expect to see?"
          placeholderTextColor={Q.color.mute}
          style={styles.input}
          accessibilityLabel="Hypothesis"
        />
      </View>

      <Text style={styles.summaryLine}>
        {`Your ${currentValue}${unit ? ` ${unit}` : ""} target is paused, not deleted.`}
      </Text>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Start experiment"
        disabled={submitting}
        onPress={() => void handleStart()}
        style={[styles.primaryBtn, { backgroundColor: accent }]}
      >
        <Text style={styles.primaryBtnText}>
          {submitting ? "Starting…" : "Start experiment"}
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: Q.space[4] },
  backRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 },
  title: { ...Q.type.titleLarge, color: Q.color.ink },
  section: { gap: Q.space[2] },
  label: { ...Q.type.captionMedium, color: Q.color.mute },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: Q.space[2] },
  chip: {
    borderWidth: 1,
    borderColor: Q.color.line,
    borderRadius: Q.radius.md,
    paddingHorizontal: Q.space[3],
    paddingVertical: Q.space[2],
    minHeight: 40,
    justifyContent: "center",
  },
  chipText: { ...Q.type.body, color: Q.color.ink },
  input: {
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: Q.radius.md,
    paddingHorizontal: Q.space[3],
    paddingVertical: Q.space[3],
    color: Q.color.ink,
    ...Q.type.bodyLarge,
  },
  summaryLine: { ...Q.type.body, color: Q.color.mute },
  errorText: { ...Q.type.caption, color: Q.accent.ember },
  primaryBtn: {
    borderRadius: Q.radius.md,
    paddingVertical: Q.space[3],
    alignItems: "center",
    minHeight: 48,
    justifyContent: "center",
  },
  primaryBtnText: { ...Q.type.bodyMedium, color: Q.color.bg },
  mute: { ...Q.type.body, color: Q.color.mute },
});
