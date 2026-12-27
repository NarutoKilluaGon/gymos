import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { X } from "lucide-react-native";
import { GuidesBrowser } from "@/components/guides/guides-browser";

import { ChangeLogSheet } from "@/components/nutrition/more-sheets";
import { PhaseBlockCard } from "@/components/ds/phase-block-card";
import { Button, Field, Label, NCard, tap } from "@/components/nutrition/nourish-ui";
import { N, NRadius } from "@/constants/nourish-theme";
import { Q, alpha } from "@/constants/quiet";
import type { useNourish } from "@/hooks/use-nourish";
import { macroTargets } from "@/services/nourish/nutrition";
import {
  computeAdaptiveTdee,
  type IntakePoint,
  type StepBaselineBand,
  type WeightPoint as AdaptiveWeightPoint,
} from "@/services/nourish/adaptive-tdee";
import { getAccountMeta, updateAccountMeta } from "@/storage/repositories/account";
import {
  CARDIO_RETURNS,
  SPLITS,
  clampCalories,
  clampWeeklyRate,
  describeChanges,
} from "@/services/nourish/targets";
import { fromKg, toKg } from "@/services/nourish/weight";
import { dayTitle } from "@/services/nourish/format";
import type { NourishSettings, SplitKey } from "@/types/nourish";
import { dateKeyFromTimestamp, getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

type Nourish = ReturnType<typeof useNourish>;
type GoalMode = "lose" | "maintain" | "gain";

const SPLIT_OPTIONS: Record<SplitKey, { short: string; detail: string }> = {
  "45,25": { short: "45 / 25", detail: "Balanced" },
  "40,30": { short: "40 / 30", detail: "Higher fat" },
  "50,20": { short: "50 / 20", detail: "Higher carb" },
};

const CARDIO_RETURN_HINTS: Record<string, string> = {
  "0": "Cardio calories do not change your daily target.",
  "0.5": "Adds back half of logged cardio calories to today's target.",
  "1": "Adds back all logged cardio calories to today's target.",
};

const STEP_BAND_OPTIONS: readonly { value: StepBaselineBand; label: string; hint: string }[] = [
  { value: "desk", label: "Desk", hint: "< 4k/d" },
  { value: "normal", label: "Normal", hint: "4k–7k" },
  { value: "active", label: "Active", hint: "7k–10k" },
  { value: "onFeet", label: "On feet", hint: "10k+" },
];

function modeFromRate(rate: number): GoalMode {
  if (rate < 0) return "lose";
  if (rate > 0) return "gain";
  return "maintain";
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function OptionChips<T extends string | number>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: readonly { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (next: T) => void;
  accessibilityLabel: string;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={s.chipRow}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={String(opt.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={opt.hint ? `${opt.label}, ${opt.hint}` : opt.label}
            onPress={() => {
              tap();
              onChange(opt.value);
            }}
            style={[s.chip, active ? s.chipActive : s.chipIdle]}
          >
            <Text style={[s.chipLabel, active ? s.chipLabelActive : s.chipLabelIdle]}>
              {opt.label}
            </Text>
            {opt.hint ? (
              <Text style={[s.chipHint, active && s.chipHintActive]}>{opt.hint}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function MeView({
  nourish,
  onChangeSettings,
}: {
  nourish: Nourish;
  onChangeSettings: (patch: Partial<NourishSettings>, description: string) => void;
}) {
  const { data, actions, weightUnit } = nourish;

  const adaptiveIntakes = useMemo<IntakePoint[]>(() => {
    if (!data) return [];
    const byDay = new Map<string, number>();
    for (const meal of data.meals) {
      const k = dateKeyFromTimestamp(meal.timestamp);
      if (!k) continue;
      byDay.set(k, (byDay.get(k) ?? 0) + (meal.calories ?? 0));
    }
    return Array.from(byDay.entries()).map(([key, kcal]) => ({ key, kcal }));
  }, [data]);

  const adaptiveResult = useMemo(
    () =>
      computeAdaptiveTdee({
        intakes: adaptiveIntakes,
        weights: (data?.weights ?? []) as AdaptiveWeightPoint[],
      }),
    [adaptiveIntakes, data?.weights],
  );

  if (!data) return <Text style={s.mute}>Loading…</Text>;

  return (
    <MeForm
      key={data.settings.changeLog.length}
      settings={data.settings}
      weightUnit={weightUnit}
      adaptiveResult={adaptiveResult}
      onChangeSettings={onChangeSettings}
      onSavePrefs={(prefs) =>
        void actions
          .saveSettings({ ...data.settings, prefs })
          .then((ok) => ok && showToast("Notes saved", "success"))
      }
    />
  );
}

function MeForm({
  settings,
  weightUnit,
  adaptiveResult,
  onChangeSettings,
  onSavePrefs,
}: {
  settings: NourishSettings;
  weightUnit: "kg" | "lb";
  adaptiveResult: ReturnType<typeof computeAdaptiveTdee>;
  onChangeSettings: (patch: Partial<NourishSettings>, description: string) => void;
  onSavePrefs: (prefs: string) => void;
}) {
  const initialDisplayRate = roundTwo(fromKg(settings.weeklyRate, weightUnit));
  const [kcal, setKcal] = useState(String(settings.kcal));
  const [protein, setProtein] = useState(String(settings.protein));
  const [split, setSplit] = useState<SplitKey>(settings.split);
  const [ret, setRet] = useState(settings.cardioReturn);
  const [goalMode, setGoalMode] = useState<GoalMode>(() => modeFromRate(settings.weeklyRate));
  const [rateMag, setRateMag] = useState(
    String(Math.abs(initialDisplayRate) || 0.25),
  );
  const [stepBand, setStepBand] = useState<StepBaselineBand>("normal");
  const [prefs, setPrefs] = useState(settings.prefs);
  const [prefsFocused, setPrefsFocused] = useState(false);
  const [changeLogOpen, setChangeLogOpen] = useState(false);
  const todayKey = getTodayKey();

  useEffect(() => {
    let mounted = true;
    void getAccountMeta()
      .then((meta) => {
        if (mounted && meta.stepBaselineBand) setStepBand(meta.stepBaselineBand);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const parsedKcal = Number(kcal);
  const parsedProtein = Number(protein);
  const parsedRateMag = Math.abs(Number(rateMag));

  const signedDisplayRate =
    goalMode === "maintain"
      ? 0
      : Number.isFinite(parsedRateMag)
        ? (goalMode === "lose" ? -1 : 1) * parsedRateMag
        : NaN;

  const previewKcal = Number.isFinite(parsedKcal) && parsedKcal > 0 ? Math.round(parsedKcal) : 0;
  const previewProtein = Number.isFinite(parsedProtein) && parsedProtein >= 0 ? Math.round(parsedProtein) : 0;
  const macros = previewKcal > 0
    ? macroTargets(previewKcal, { protein: previewProtein, split })
    : null;

  const isDirty =
    (Number.isFinite(parsedKcal) && Math.round(parsedKcal) !== settings.kcal) ||
    (Number.isFinite(parsedProtein) && Math.round(parsedProtein) !== settings.protein) ||
    split !== settings.split ||
    ret !== settings.cardioReturn ||
    (Number.isFinite(signedDisplayRate) &&
      roundTwo(toKg(signedDisplayRate, weightUnit)) !== roundTwo(settings.weeklyRate));

  const prefsDirty = prefs !== settings.prefs;

  function save() {
    if (!Number.isFinite(parsedKcal) || parsedKcal <= 0) {
      showToast("Enter a valid daily calorie target");
      return;
    }
    if (!Number.isFinite(parsedProtein) || !(Math.round(parsedProtein) >= 20 && Math.round(parsedProtein) <= 500)) {
      showToast("Protein should be between 20 and 500 g");
      return;
    }
    if (goalMode !== "maintain" && (!Number.isFinite(parsedRateMag) || parsedRateMag <= 0)) {
      showToast("Enter a weekly rate greater than 0, or choose Maintain");
      return;
    }

    let nextKcal = Math.round(parsedKcal);
    const nextProtein = Math.round(parsedProtein);
    const rawRateKg = goalMode === "maintain" ? 0 : toKg(signedDisplayRate, weightUnit);
    let nextRate = rawRateKg;

    const kcalResult = clampCalories(nextKcal);
    if (kcalResult.clamped) {
      nextKcal = kcalResult.kcal;
      setKcal(String(nextKcal));
      showToast(kcalResult.message ?? "Capped at 1,200 kcal for safety.");
    }

    const rateResult = clampWeeklyRate(nextRate, settings.fallbackWeightKg);
    if (rateResult.clamped) {
      nextRate = rateResult.rateKg;
      setRateMag(String(Math.abs(roundTwo(fromKg(nextRate, weightUnit)))));
      showToast(rateResult.message ?? "Weekly weight change rate clamped for safety.");
    }

    const patch: Partial<NourishSettings> = {
      kcal: nextKcal,
      protein: nextProtein,
      split,
      cardioReturn: ret,
      weeklyRate: roundTwo(nextRate),
    };
    const changes = describeChanges(settings, { ...settings, ...patch });

    if (changes.length === 0) {
      showToast("No changes to save", "success");
      return;
    }

    onChangeSettings(patch, changes.join(", "));
  }

  const [guidesOpen, setGuidesOpen] = useState(false);
  return (
    <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open nutrition guides"
        onPress={() => setGuidesOpen(true)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 12,
          paddingHorizontal: 14,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: Q.color.line,
          backgroundColor: Q.color.surface,
          marginBottom: 10,
        }}
      >
        <Text style={{ fontFamily: Q.font.sansMedium, fontSize: 14, color: Q.color.ink }}>
          Nutrition & tracking guides
        </Text>
        <Text style={{ fontFamily: Q.font.sansMedium, fontSize: 13, color: Q.accent.sage }}>
          Read ›
        </Text>
      </Pressable>

      <Modal
        visible={guidesOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setGuidesOpen(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable
            style={{ ...StyleSheet.absoluteFill, backgroundColor: Q.color.scrim }}
            onPress={() => setGuidesOpen(false)}
          />
          <View
            style={{
              maxHeight: "90%",
              backgroundColor: Q.color.bg,
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              padding: 20,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 12,
              }}
            >
              <Text style={{ fontFamily: Q.font.displaySemiBold, fontSize: 20, color: Q.color.ink }}>
                Nutrition guides
              </Text>
              <Pressable onPress={() => setGuidesOpen(false)} hitSlop={10}>
                <X size={20} color={Q.color.ink} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <GuidesBrowser
                initialCategory="nutrition"
                onNavigate={() => setGuidesOpen(false)}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <PhaseBlockCard
        domain="nourish"
        accentColor={Q.accent.sage}
        defaultKcal={settings.kcal}
        defaultProtein={settings.protein}
        defaultWeeklyRateKg={settings.weeklyRate}
        onNourishApplyTargets={({ kcal: nextKcal, weeklyRateKg, description }) => {
          setKcal(String(nextKcal));
          setGoalMode(modeFromRate(weeklyRateKg));
          setRateMag(String(Math.abs(roundTwo(fromKg(weeklyRateKg, weightUnit))) || 0.25));
          onChangeSettings({ kcal: nextKcal, weeklyRate: weeklyRateKg }, description);
        }}
        onNourishReturnMaintenance={() => {
          setGoalMode("maintain");
          setRateMag("0");
          onChangeSettings({ weeklyRate: 0 }, "Nutrition goal block ended — returned to maintenance");
        }}
      />

      <NCard style={s.gap}>
        <View style={s.cardHeader}>
          <Label>Daily targets</Label>
          <Text style={[s.statusPill, isDirty ? s.statusDirty : s.statusClean]}>
            {isDirty ? "Unsaved changes" : "Saved"}
          </Text>
        </View>

        <View style={s.twoCol}>
          <View style={s.col}>
            <Field label="Calories (kcal)" value={kcal} onChangeText={setKcal} keyboardType="number-pad" />
          </View>
          <View style={s.col}>
            <Field label="Protein (g)" value={protein} onChangeText={setProtein} keyboardType="number-pad" />
          </View>
        </View>
        <Text style={[s.helper, s.mb10]}>
          {goalMode === "maintain"
            ? "Goal-adjusted daily target (holding steady near maintenance)."
            : Number.isFinite(signedDisplayRate) && signedDisplayRate !== 0
              ? `Goal-adjusted daily target — includes roughly ${signedDisplayRate > 0 ? "+" : ""}${Math.round((toKg(signedDisplayRate, weightUnit) * 7700) / 7)} kcal/day for ${goalMode === "gain" ? "gaining" : "losing"} ${Math.abs(roundTwo(signedDisplayRate))} ${weightUnit}/week (not maintenance).`
              : "Goal-adjusted daily eating target (not maintenance)."}
        </Text>

        {macros ? (
          <View style={s.previewBox} accessibilityLiveRegion="polite">
            <Text style={s.previewTitle}>Daily macro split</Text>
            <View style={s.previewRow}>
              <View style={s.previewItem}>
                <Text style={s.previewVal}>{macros.protein} g</Text>
                <Text style={s.previewKey}>Protein</Text>
              </View>
              <View style={[s.previewItem, s.previewDivider]}>
                <Text style={s.previewVal}>{macros.carbs} g</Text>
                <Text style={s.previewKey}>Carbs</Text>
              </View>
              <View style={[s.previewItem, s.previewDivider]}>
                <Text style={s.previewVal}>{macros.fat} g</Text>
                <Text style={s.previewKey}>Fat</Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={s.section}>
          <Label>Carb / fat split (% of calories)</Label>
          <OptionChips
            accessibilityLabel="Carb and fat split percentage"
            value={split}
            onChange={setSplit}
            options={SPLITS.map((v) => ({
              value: v,
              label: SPLIT_OPTIONS[v].short,
              hint: SPLIT_OPTIONS[v].detail,
            }))}
          />
          <Text style={s.helper}>First number is carbs %, second is fat %. Protein stays fixed.</Text>
        </View>

        <View style={s.section}>
          <Label>Cardio added back</Label>
          <OptionChips
            accessibilityLabel="Cardio calories added back"
            value={ret}
            onChange={setRet}
            options={CARDIO_RETURNS.map((o) => ({
              value: o.value,
              label: o.label,
              hint: o.value === 0 ? "0%" : o.value === 0.5 ? "50%" : "100%",
            }))}
          />
          <Text style={s.helper}>{CARDIO_RETURN_HINTS[String(ret)]}</Text>
        </View>

        <View style={s.section}>
          <Label>Daily baseline steps (no double-counting)</Label>
          <OptionChips
            accessibilityLabel="Daily baseline steps band"
            value={stepBand}
            onChange={(next) => {
              setStepBand(next);
              void updateAccountMeta({ stepBaselineBand: next })
                .then(() => showToast("Baseline steps updated", "success"))
                .catch(() => showToast("Couldn't save baseline"));
            }}
            options={STEP_BAND_OPTIONS}
          />
          <Text style={s.helper}>
            Only steps above this band add bonus calories — prevents double-counting Mifflin–St Jeor activity.
          </Text>
        </View>

        <View style={s.section}>
          <Label>Adaptive maintenance (on-device)</Label>
          {adaptiveResult.ready ? (
            <Text style={s.helper}>
              {`Estimated real maintenance: ${adaptiveResult.maintenanceKcal.toLocaleString()} kcal/day · ${adaptiveResult.explanation}`}
            </Text>
          ) : (
            <Text style={s.helper}>
              {`Still calibrating — ${adaptiveResult.reason}`}
            </Text>
          )}
        </View>

        <View style={s.section}>
          <Label>Weight goal</Label>
          <OptionChips
            accessibilityLabel="Weight goal direction"
            value={goalMode}
            onChange={(next) => {
              setGoalMode(next);
              if (next !== "maintain" && (!Number.isFinite(parsedRateMag) || parsedRateMag <= 0)) {
                setRateMag("0.25");
              }
            }}
            options={[
              { value: "lose", label: "Lose" },
              { value: "maintain", label: "Maintain" },
              { value: "gain", label: "Gain" },
            ]}
          />
          {goalMode !== "maintain" ? (
            <View style={s.rateWrap}>
              <Field
                label={`Rate (${weightUnit} per week)`}
                value={rateMag}
                onChangeText={setRateMag}
                keyboardType="decimal-pad"
              />
              {Number.isFinite(parsedRateMag) && parsedRateMag > 0 ? (
                <Text style={s.helper}>
                  {goalMode === "lose"
                    ? `Target: losing ${roundTwo(parsedRateMag)} ${weightUnit}/week`
                    : `Target: gaining ${roundTwo(parsedRateMag)} ${weightUnit}/week`}
                </Text>
              ) : null}
            </View>
          ) : (
            <Text style={s.helper}>Target: holding steady near your current weight.</Text>
          )}
        </View>

        <Button label="Save targets" onPress={save} disabled={!isDirty} />

        <View style={s.guardBox}>
          <Text style={s.guardText}>
            Targets are guarded: changes are tracked and editing within 14 days asks for confirmation before shifting your targets again.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Why did my targets change?"
            onPress={() => {
              tap();
              setChangeLogOpen(true);
            }}
            style={s.whyBtn}
          >
            <Text style={s.whyLink}>Why did my targets change? ›</Text>
          </Pressable>
        </View>
      </NCard>

      <NCard style={s.gap}>
        <View style={s.cardHeader}>
          <Label>Nutrition memory</Label>
          {prefsDirty ? <Text style={[s.statusPill, s.statusDirty]}>Unsaved</Text> : null}
        </View>
        <Text style={[s.mute, s.mb10]}>
          Dislikes and restrictions, like “vegetarian, no mushrooms”. Used to
          filter protein ideas.
        </Text>
        <TextInput
          accessibilityLabel="Nutrition memory notes"
          value={prefs}
          onChangeText={setPrefs}
          onFocus={() => setPrefsFocused(true)}
          onBlur={() => setPrefsFocused(false)}
          multiline
          placeholder="Vegetarian, eggs are fine, no mushrooms"
          placeholderTextColor={N.dim}
          selectionColor={N.acc}
          style={[s.area, prefsFocused && s.areaFocused]}
        />
        <Button
          label="Save notes"
          kind="secondary"
          onPress={() => onSavePrefs(prefs)}
          disabled={!prefsDirty}
        />
      </NCard>

      <NCard style={s.gap}>
        <Label>Change history</Label>
        {settings.changeLog.length === 0 ? (
          <Text style={[s.mute, s.mt8]}>No target changes yet.</Text>
        ) : (
          <View style={s.logList}>
            {[...settings.changeLog].reverse().map((entry, idx) => {
              const key = dateKeyFromTimestamp(entry.date);

              return (
                <View
                  key={entry.date + entry.change}
                  style={[s.log, idx > 0 && s.logDivider]}
                >
                  <Text style={s.logDate}>{key ? dayTitle(key, todayKey) : entry.date}</Text>
                  <Text style={s.body}>{entry.change}</Text>
                </View>
              );
            })}
          </View>
        )}
      </NCard>

      <Text style={s.footerNote}>
        Backup and restore live in Hub › Export, which includes everything here.
      </Text>

      <ChangeLogSheet
        visible={changeLogOpen}
        onClose={() => setChangeLogOpen(false)}
        changeLog={settings.changeLog}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { paddingHorizontal: 0, paddingVertical: 8, paddingBottom: 40 },
  gap: { marginBottom: 14 },
  mb10: { marginBottom: 10 },
  mt8: { marginTop: 8 },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  statusPill: {
    fontSize: 11,
    fontWeight: "600",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: NRadius.pill,
    overflow: "hidden",
  },
  statusClean: {
    color: N.mute,
    backgroundColor: N.card2,
  },
  statusDirty: {
    color: N.acc,
    backgroundColor: alpha(N.acc, 0.14),
  },
  twoCol: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },
  col: {
    flex: 1,
  },
  previewBox: {
    backgroundColor: N.card2,
    borderRadius: NRadius.control,
    borderWidth: 1,
    borderColor: N.line,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  previewTitle: {
    color: N.mute,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 8,
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  previewItem: {
    flex: 1,
    alignItems: "center",
  },
  previewDivider: {
    borderLeftWidth: 1,
    borderLeftColor: N.line,
  },
  previewVal: {
    color: N.ink,
    fontSize: 15,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  previewKey: {
    color: N.mute,
    fontSize: 11,
    marginTop: 2,
  },
  section: {
    marginBottom: 16,
    gap: 8,
  },
  chipRow: {
    flexDirection: "row",
    gap: 8,
  },
  chip: {
    flex: 1,
    minHeight: 44,
    borderRadius: NRadius.control,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  chipIdle: {
    backgroundColor: N.card,
    borderColor: Q.color.lineStrong,
  },
  chipActive: {
    backgroundColor: alpha(N.acc, 0.12),
    borderColor: N.acc,
  },
  chipLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
  chipLabelIdle: {
    color: N.mute,
  },
  chipLabelActive: {
    color: N.ink,
  },
  chipHint: {
    fontSize: 11,
    color: N.mute,
    marginTop: 2,
  },
  chipHintActive: {
    color: N.acc,
  },
  rateWrap: {
    marginTop: 4,
    gap: 6,
  },
  helper: {
    color: N.mute,
    fontSize: 12,
    lineHeight: 16,
  },
  mute: { color: N.mute, fontSize: 13, lineHeight: 18 },
  body: { color: N.ink, fontSize: 14, lineHeight: 20 },
  logList: {
    marginTop: 8,
  },
  log: {
    paddingVertical: 10,
  },
  logDivider: {
    borderTopWidth: 1,
    borderTopColor: N.line,
  },
  logDate: {
    color: N.mute,
    fontSize: 12,
    marginBottom: 2,
  },
  area: {
    backgroundColor: N.card2,
    borderRadius: NRadius.control,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    color: N.ink,
    fontSize: 15,
    lineHeight: 21,
    minHeight: 96,
    padding: 14,
    textAlignVertical: "top",
    marginBottom: 12,
  },
  areaFocused: {
    borderColor: N.acc,
  },
  guardBox: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: N.line,
  },
  guardText: {
    color: N.mute,
    fontSize: 12,
    lineHeight: 17,
  },
  whyBtn: {
    marginTop: 4,
    minHeight: 40,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  whyLink: {
    color: N.acc,
    fontSize: 13,
    fontWeight: "600",
  },
  footerNote: {
    color: N.mute,
    fontSize: 12,
    lineHeight: 17,
    paddingHorizontal: 4,
  },
});
