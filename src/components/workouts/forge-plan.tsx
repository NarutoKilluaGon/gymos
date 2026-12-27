import { useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Reanimated from "react-native-reanimated";
import { ChevronLeft, Plus, X } from "lucide-react-native";
import { Modal } from "react-native";
import { GuidesBrowser } from "@/components/guides/guides-browser";

import { Crossfade } from "@/components/ds/seg";
import { LibraryList, type LibraryItem, type LibraryScopeTab } from "@/components/ds/library-list";
import { PhaseBlockCard } from "@/components/ds/phase-block-card";
import { ExerciseDetailView } from "@/components/ds/exercise-detail-view";
import { MUSCLE_GROUPS, EXERCISES, type Exercise, type MuscleGroup } from "@/data/exercises";
import { archiveCustomExercise, restoreCustomExercise } from "@/storage/repositories/forge-settings";
import {
  DraftScope,
  DraftTextField,
  NumberField,
  type DraftRegistry,
} from "@/components/workouts/forge-session";
import {
  ConfirmSheet,
  DayMenuSheet,
  ExercisePickerSheet,
  NewPlanSheet,
  PlanExerciseMenuSheet,
  RenameSheet,
  SupersetInfoSheet,
} from "@/components/workouts/forge-sheets";
import { Button, Field, Label, Pill, Seg } from "@/components/workouts/forge-ui";
import { F } from "@/constants/forge-theme";
import { Q } from "@/constants/quiet";
import type { ForgeData } from "@/hooks/use-forge";
import { hapticLight } from "@/utils/haptics";
import { listLayout } from "@/utils/motion";
import { parseRepTarget } from "@/services/forge/build";
import { convert, round1, toKg, type WeightUnit } from "@/services/forge/load";
import {
  addDay,
  addPlanExercise,
  duplicateDay,
  movePlanExerciseDown,
  movePlanExerciseUp,
  newPlan,
  planExerciseFor,
  planFromTemplate,
  reinsertDay,
  reinsertPlanExercise,
  removeDay,
  removePlanExercise,
  renameDay,
  toggleScheduleDay,
  updatePlanExercise,
} from "@/services/forge/plan";
import { activePlan, MAX_REST_SECONDS } from "@/services/forge/settings";
import type { CatalogExercise, ForgeSettings, Plan, PlanExercise } from "@/types/forge";
import { showToast, showUndoToast } from "@/utils/toast";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function GuidesLinkButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={{ paddingHorizontal: 8, paddingVertical: 6 }}
        accessibilityRole="button"
        accessibilityLabel="Open training guides"
      >
        <Text style={{ fontFamily: Q.font.sansMedium, fontSize: 13, color: F.acc }}>
          Guides
        </Text>
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable
            style={{ ...StyleSheet.absoluteFill, backgroundColor: Q.color.scrim }}
            onPress={() => setOpen(false)}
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
                Training guides
              </Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={10}>
                <X size={20} color={Q.color.ink} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <GuidesBrowser
                initialCategory="training"
                onNavigate={() => setOpen(false)}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}
const REST_CHOICES = [
  { value: 0, label: "Off" },
  { value: 60, label: "60s" },
  { value: 90, label: "90s" },
  { value: 120, label: "2m" },
  { value: 180, label: "3m" },
] as const;

type Change = (current: ForgeSettings) => ForgeSettings;

export function PlanView({
  data,
  unit,
  onSave,
  onCreateExercise,
  onRenameCustom,
  drafts,
}: {
  data: ForgeData;
  unit: WeightUnit;
  onSave: (change: Change) => Promise<boolean>;
  /** Lets the parent commit pending number drafts before leaving this tab. */
  drafts?: DraftRegistry;
  onCreateExercise: (
    name: string,
    muscle: MuscleGroup,
    bodyweight: boolean,
  ) => Promise<CatalogExercise | null>;
  onRenameCustom?: (id: string, name: string) => Promise<boolean>;
}) {
  const { settings, catalog, custom } = data;
  const plan = activePlan(settings);
  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [swapExercise, setSwapExercise] = useState<{ dayId: string; index: number } | null>(null);
  const [addDayName, setAddDayName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [menuDay, setMenuDay] = useState<string | null>(null);
  const [renameDayTarget, setRenameDayTarget] = useState<{ id: string; name: string } | null>(null);
  const [renameCustomTarget, setRenameCustomTarget] = useState<{ id: string; name: string } | null>(null);
  const [exerciseMenu, setExerciseMenu] = useState<{ dayId: string; index: number } | null>(null);
  const [supersetInfoOpen, setSupersetInfoOpen] = useState(false);
  const [exerciseLibraryOpen, setExerciseLibraryOpen] = useState(false);
  const [exerciseDetailItem, setExerciseDetailItem] = useState<CatalogExercise | Exercise | null>(null);
  const [exerciseScope, setExerciseScope] = useState("all");

  const exerciseLibraryItems: LibraryItem[] = catalog.map((e) => ({
    id: e.id,
    name: e.name,
    sub: e.primaryMuscles?.join(", ") || (e.bodyweight ? "Bodyweight" : e.loadType ?? "Standard"),
    rightValue: e.muscleGroup,
    category: e.muscleGroup.toLowerCase(),
    archived: e.archived,
  }));

  const exerciseScopeTabs: LibraryScopeTab[] = [
    { id: "all", label: "All" },
    ...MUSCLE_GROUPS.map((g) => ({ id: g.toLowerCase(), label: g })),
  ];

  const currentDay =
    plan?.days.find((d) => d.id === activeDayId) ?? plan?.days[0] ?? null;

  const moveDay = (dayId: string, direction: -1 | 1) => {
    edit((current, now) => {
      const idx = current.days.findIndex((d) => d.id === dayId);
      if (idx === -1) return current;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= current.days.length) return current;
      const days = [...current.days];
      const [moved] = days.splice(idx, 1);
      if (!moved) return current;
      days.splice(targetIdx, 0, moved);
      return { ...current, days, updatedAt: now.toISOString() };
    });
  };

  /** Edit the active plan atomically against whatever is stored now.
   *  Resolves whether the change was saved (false when there is no plan). */
  const save = (change: (current: Plan, now: Date) => Plan): Promise<boolean> => {
    if (!plan) return Promise.resolve(false);

    const id = plan.id;

    return onSave((current) => ({
      ...current,
      plans: current.plans.map((entry) =>
        entry.id === id ? change(entry, new Date()) : entry,
      ),
    }));
  };

  const edit = (change: (current: Plan, now: Date) => Plan) => {
    void save(change);
  };

  /** Edit one exercise row, but only if that row is still the same
   *  exercise (a draft for a removed row must not hit its neighbour). */
  const editRow = (dayId: string, index: number, exerciseId: string, patch: Partial<PlanExercise>) =>
    edit((current, now) =>
      current.days.find((entry) => entry.id === dayId)?.exercises[index]?.exerciseId === exerciseId
        ? updatePlanExercise(current, dayId, index, patch, now)
        : current,
    );

  /** Row actions that address an exercise by position (remove, move up,
   *  superset). `shown` is the day's rows as rendered when the button was
   *  drawn. The change only applies if the stored row at `index` is still the
   *  same exercise, and, when `around` names a neighbour the action also
   *  shifts or touches (-1 previous, +1 next), that neighbour is unchanged
   *  too. Otherwise this button is stale (an earlier tap already removed or
   *  moved a row) and nothing happens, rather than hitting whichever row slid
   *  into that index. Editing sets, reps or weight does not affect the check. */
  const editRowAt = (
    dayId: string,
    shown: readonly PlanExercise[],
    index: number,
    around: -1 | 0 | 1,
    change: (current: Plan, now: Date) => Plan,
  ) =>
    edit((current, now) => {
      const stored = current.days.find((entry) => entry.id === dayId)?.exercises;
      const same = (i: number) => stored?.[i]?.exerciseId === shown[i]?.exerciseId;

      return stored && same(index) && (around === 0 || same(index + around))
        ? change(current, now)
        : current;
    });

  // One New plan per opening of the sheet: two quick taps (a template, then
  // Blank, or the same one twice) must not create two plans. Held until the
  // save settles, because the sheet stays tappable while it slides away.
  const creating = useRef(false);

  const create = (template: string | null, name: string) => {
    if (creating.current) return;

    creating.current = true;

    const made =
      (template ? planFromTemplate(template, catalog) : null) ?? newPlan(name);

    if (name.trim()) made.name = name.trim();

    void onSave((current) => ({
      ...current,
      plans: [...current.plans, made],
      activePlanId: made.id,
    })).finally(() => {
      creating.current = false;
    });
  };

  // Add day: keep the typed name until the day is really saved, and ignore a
  // second tap while a save is running (it would add a second, default-named
  // "Day" once the field cleared).
  const addingDay = useRef(false);

  const submitDay = async () => {
    if (addingDay.current) return;

    addingDay.current = true;

    const name = addDayName;

    try {
      const ok = await save((current, now) => {
        const next = addDay(current, name, now);
        const lastDay = next.days[next.days.length - 1];
        if (lastDay) setActiveDayId(lastDay.id);
        return next;
      });

      // Clear only after success, and only if the field still holds what was
      // submitted (the person may have started typing the next name).
      if (ok) setAddDayName((typed) => (typed === name ? "" : typed));
    } finally {
      addingDay.current = false;
    }
  };

  if (exerciseDetailItem) {
    return (
      <ExerciseDetailView
        exercise={exerciseDetailItem}
        onBack={() => setExerciseDetailItem(null)}
        onArchive={async (ex) => {
          if ("custom" in ex && ex.custom) {
            await archiveCustomExercise(ex.id);
            setExerciseDetailItem((prev) => (prev ? { ...prev, archived: true } : null));
            showToast(`${ex.name} archived`);
          }
        }}
        onRestore={async (ex) => {
          if ("custom" in ex && ex.custom) {
            await restoreCustomExercise(ex.id);
            setExerciseDetailItem((prev) => (prev ? { ...prev, archived: false } : null));
            showToast(`${ex.name} restored`);
          }
        }}
      />
    );
  }

  if (exerciseLibraryOpen) {
    return (
      <View style={s.libraryContainer}>
        <View style={s.libraryHeader}>
          <Pressable
            onPress={() => setExerciseLibraryOpen(false)}
            hitSlop={12}
            style={s.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to Plan"
          >
            <ChevronLeft size={22} color={Q.color.ink} strokeWidth={2} />
          </Pressable>
          <Text style={s.libraryHeaderTitle}>Exercises</Text>
          <Text style={s.libraryModule}>Forge</Text>
        </View>
        <LibraryList
          accentColor={Q.accent.ember}
          items={exerciseLibraryItems}
          scopeTabs={exerciseScopeTabs}
          selectedScope={exerciseScope}
          onSelectScope={setExerciseScope}
          searchPlaceholder="Search exercises..."
          onSelectItem={(item) => {
            const found =
              catalog.find((c) => c.id === item.id) ??
              EXERCISES.find((e) => e.id === item.id) ??
              null;
            if (found) setExerciseDetailItem(found);
          }}
          onAddItem={() => {
            setPickFor("custom");
          }}
          addLabel="+ New Exercise"
          onRestoreItem={async (item) => {
            await restoreCustomExercise(item.id);
            showToast(`${item.name} restored`);
          }}
        />
        {pickFor === "custom" ? (
          <ExercisePickerSheet
            visible={pickFor === "custom"}
            onClose={() => setPickFor(null)}
            catalog={catalog}
            onPick={() => setPickFor(null)}
            onCreate={async (name, muscle, bw) => {
              const created = await onCreateExercise(name, muscle, bw);
              setPickFor(null);
              return created;
            }}
          />
        ) : null}
      </View>
    );
  }

  return (
    <DraftScope value={drafts ?? null}>
      <View style={s.root}>
        <PhaseBlockCard
          domain="forge"
          accentColor={Q.accent.ember}
          plans={settings.plans.map((p) => ({ id: p.id, name: p.name }))}
          activePlanId={plan?.id}
          onActivatePlan={(planId) =>
            void onSave((current) => ({ ...current, activePlanId: planId }))
          }
          onCreatePlanForBlock={async (name) => {
            const createdPlan = newPlan(name);
            const ok = await onSave((current) => ({
              ...current,
              plans: [...current.plans, createdPlan],
              activePlanId: createdPlan.id,
            }));
            return ok ? createdPlan.id : null;
          }}
        />

        {/* PLAN SELECTION PILLS & EXERCISES LINK */}
        <View style={s.pills}>
          {settings.plans.map((entry) => (
            <Pill
              key={entry.id}
              label={entry.name}
              active={entry.id === plan?.id}
              onPress={() => void onSave((current) => ({ ...current, activePlanId: entry.id }))}
            />
          ))}
          <Pill label="+ New plan" onPress={() => setNewOpen(true)} />
          <Pressable
            onPress={() => setExerciseLibraryOpen(true)}
            hitSlop={8}
            style={s.exercisesLinkBtn}
            accessibilityRole="button"
            accessibilityLabel="Exercises"
          >
            <Text style={s.exercisesLinkText}>Exercises</Text>
          </Pressable>
          <GuidesLinkButton />
        </View>

        {!plan ? (
          <View style={s.gap}>
            <Text style={s.meta}>No plan yet. Pick a template or start blank.</Text>
            <View style={{ marginTop: 12 }}>
              <Button label="Create a plan" onPress={() => setNewOpen(true)} />
            </View>
          </View>
        ) : (
          <>
            {/* PLAN CONFIGURATION (FLAT) */}
            <View style={s.gap}>
              <DraftTextField
                heading="Plan name"
                accessibilityLabel="Plan name"
                value={plan.name}
                key={plan.id}
                onCommit={(text) => {
                  const name = text.trim();

                  if (name && name !== plan.name) {
                    edit((current, now) => ({
                      ...current,
                      name,
                      updatedAt: now.toISOString(),
                    }));
                  }
                }}
              />
              <Label>Order</Label>
              <Seg
                options={[
                  { value: "week", label: "By weekday" },
                  { value: "rotate", label: "Rotate" },
                ]}
                value={plan.rotate ? "rotate" : "week"}
                onChange={(value) =>
                  edit((current, now) => ({
                    ...current,
                    rotate: value === "rotate",
                    updatedAt: now.toISOString(),
                  }))
                }
              />
              <Text style={s.meta}>
                {plan.rotate
                  ? "Each workout starts the day after the one you did last."
                  : "Pick the weekdays each day is scheduled on."}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Deload week"
                hitSlop={8}
                style={s.textLinkBtn}
                onPress={() =>
                  edit((current, now) => ({
                    ...current,
                    deload: !current.deload,
                    updatedAt: now.toISOString(),
                  }))
                }
              >
                <Text style={[s.textLink, plan.deload && { color: Q.accent.ember }]}>
                  {plan.deload ? "Deload week (active)" : "Deload week"}
                </Text>
              </Pressable>
            </View>

            {/* 4.3 DAY PICKER STRIP: TEXT TABS (3.3) */}
            {plan.days.length > 0 ? (
              <View style={s.dayPickerContainer}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={s.dayStrip}
                >
                  {plan.days.map((day) => {
                    const isActive = day.id === currentDay?.id;

                    return (
                      <Pressable
                        key={day.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Day ${day.name}`}
                        onPress={() => setActiveDayId(day.id)}
                        style={s.dayTab}
                      >
                        <View
                          style={[
                            s.tabDot,
                            { backgroundColor: isActive ? Q.accent.ember : "transparent" },
                          ]}
                        />
                        <Text style={[s.dayTabText, isActive && s.dayTabTextActive]}>
                          {day.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {/* ACTIVE DAY VIEW (FLAT) */}
            {currentDay ? (
              <Crossfade triggerKey={currentDay.id} duration={160}>
                <View key={currentDay.id} style={s.gap}>
                <View style={s.dayHead}>
                  <DraftTextField
                    value={currentDay.name}
                    onCommit={(text) =>
                      edit((current, now) => renameDay(current, currentDay.id, text, now))
                    }
                    style={s.dayName}
                    placeholderTextColor={F.dim}
                    selectionColor={F.acc}
                    accessibilityLabel="Day name"
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Day ${currentDay.name} options`}
                    hitSlop={8}
                    style={s.menuBtn}
                    onPress={() => setMenuDay(currentDay.id)}
                  >
                    <Text style={s.menuIcon}>⋯</Text>
                  </Pressable>
                </View>

                {/* 4.3 WEEKDAY ASSIGNMENT: SEVEN SMALL TEXT TOGGLES */}
                {!plan.rotate ? (
                  <View style={s.weekdayRow}>
                    {WEEKDAYS.map((label, weekday) => {
                      const owner = plan.schedule[String(weekday)];
                      const isSelected = owner === currentDay.id;

                      return (
                        <Pressable
                          key={label}
                          accessibilityRole="button"
                          accessibilityLabel={label}
                          hitSlop={8}
                          onPress={() =>
                            edit((current, now) =>
                              toggleScheduleDay(current, weekday, currentDay.id, now),
                            )
                          }
                          style={s.weekdayToggle}
                        >
                          <View
                            style={[
                              s.tabDot,
                              { backgroundColor: isSelected ? Q.accent.ember : "transparent" },
                            ]}
                          />
                          <Text
                            style={[
                              s.weekdayText,
                              isSelected && s.weekdayTextSelected,
                            ]}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}

                {/* EXERCISES IN ACTIVE DAY */}
                {currentDay.exercises.map((exercise, index) => {
                  const isSupersetLeader = !!exercise.superset;
                  const isSupersetPartner =
                    index > 0 && !!currentDay.exercises[index - 1]?.superset;
                  const inSuperset = isSupersetLeader || isSupersetPartner;

                  const catalogEx = catalog.find((c) => c.id === exercise.exerciseId);
                  const muscleGroup = catalogEx?.muscleGroup ?? "Exercise";
                  const primaryMuscles = catalogEx?.primaryMuscles?.length
                    ? catalogEx.primaryMuscles.join(", ")
                    : null;
                  const muscleSub = primaryMuscles ? `${muscleGroup} · ${primaryMuscles}` : muscleGroup;

                  const repParsed = parseRepTarget(exercise.reps);
                  const isFailure = repParsed.kind === "amrap";
                  const repHint =
                    repParsed.kind === "amrap"
                      ? repParsed.min
                        ? `To failure, aim for ${repParsed.min}+`
                        : "To failure (AMRAP). Add a minimum, like 8+, to enable auto-progression"
                      : repParsed.kind === "range"
                        ? `${repParsed.min}–${repParsed.max} reps`
                        : `${repParsed.min || 8} reps`;

                  return (
                    <PlanExerciseRow
                      key={`${exercise.exerciseId}-${index}`}
                      inSuperset={Boolean(inSuperset)}
                      onMoveUp={
                        index > 0
                          ? () => {
                              void hapticLight();
                              editRowAt(
                                currentDay.id,
                                currentDay.exercises,
                                index,
                                -1,
                                (current, now) =>
                                  movePlanExerciseUp(current, currentDay.id, index, now),
                              );
                            }
                          : undefined
                      }
                      onMoveDown={
                        index < currentDay.exercises.length - 1
                          ? () => {
                              void hapticLight();
                              editRowAt(
                                currentDay.id,
                                currentDay.exercises,
                                index,
                                1,
                                (current, now) =>
                                  movePlanExerciseDown(current, currentDay.id, index, now),
                              );
                            }
                          : undefined
                      }
                    >
                      {(panHandlers) => (
                        <>
                          {/* Superset header rail indicator if leader */}
                          {isSupersetLeader ? (
                            <View style={s.supersetTagRow}>
                              <View style={s.supersetBadge}>
                                <Text style={s.supersetBadgeText}>SUPERSET</Text>
                              </View>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="What's a superset?"
                                onPress={() => setSupersetInfoOpen(true)}
                                hitSlop={6}
                              >
                                <Text style={s.supersetHelpLink}>{"What's this?"}</Text>
                              </Pressable>
                            </View>
                          ) : null}

                          {/* Header line: index badge, editable name, overflow menu */}
                          <View style={s.exHeaderLine}>
                            <View
                              {...panHandlers}
                              style={s.indexBadge}
                              accessibilityLabel={`Reorder ${exercise.name}`}
                            >
                              <Text style={s.indexBadgeText}>{index + 1}</Text>
                            </View>
                            <View style={s.nameWrapper}>
                          <DraftTextField
                            accessibilityLabel={`${exercise.name} name`}
                            value={exercise.name}
                            onCommit={(text) =>
                              editRow(currentDay.id, index, exercise.exerciseId, {
                                name: text.trim() || exercise.name,
                              })
                            }
                            style={s.exName}
                            placeholder="Exercise name"
                            placeholderTextColor={F.dim}
                            selectionColor={F.acc}
                          />
                          <Text style={s.muscleLine}>{muscleSub}</Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${exercise.name} options`}
                          hitSlop={8}
                          style={s.rowMenuBtn}
                          onPress={() =>
                            setExerciseMenu({ dayId: currentDay.id, index })
                          }
                        >
                          <Text style={s.menuIcon}>⋯</Text>
                        </Pressable>
                      </View>

                      {/* Targets line: Sets, Reps, Failure toggle, Weight */}
                      <View style={s.targets}>
                        <NumberField
                          label={`${exercise.name} sets`}
                          value={exercise.sets}
                          placeholder="sets"
                          onCommit={(sets) =>
                            editRow(currentDay.id, index, exercise.exerciseId, {
                              sets: Math.min(20, Math.max(1, sets || 1)),
                            })
                          }
                        />
                        <Text style={s.times}>×</Text>
                        <DraftTextField
                          accessibilityLabel={`${exercise.name} reps`}
                          value={exercise.reps}
                          onCommit={(text) =>
                            editRow(currentDay.id, index, exercise.exerciseId, {
                              reps: text.trim() || "8-10",
                            })
                          }
                          style={s.reps}
                          placeholder="8-10"
                          placeholderTextColor={F.dim}
                          selectionColor={F.acc}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${exercise.name} failure toggle`}
                          hitSlop={6}
                          onPress={() => {
                            if (isFailure) {
                              const back = repParsed.min
                                ? `${repParsed.min}-${repParsed.min + 2}`
                                : "8-10";
                              editRow(currentDay.id, index, exercise.exerciseId, {
                                reps: back,
                              });
                            } else {
                              const min = repParsed.min || 8;
                              editRow(currentDay.id, index, exercise.exerciseId, {
                                reps: `${min}+`,
                              });
                            }
                          }}
                          style={[s.failBtn, isFailure && s.failBtnActive]}
                        >
                          <Text style={[s.failBtnText, isFailure && s.failBtnTextActive]}>
                            {isFailure ? "Failure" : "To fail"}
                          </Text>
                        </Pressable>
                        <Text style={s.times}>@</Text>
                        <NumberField
                          label={`${exercise.name} weight`}
                          decimal
                          value={
                            exercise.weight
                              ? round1(convert(exercise.weight, "kg", unit))
                              : undefined
                          }
                          placeholder={unit}
                          onCommit={(value) =>
                            editRow(currentDay.id, index, exercise.exerciseId, {
                              weight: Math.max(0, toKg(value, unit)),
                            })
                          }
                        />
                        <Text style={s.unitText}>{unit}</Text>
                      </View>

                      {/* Rep expression hint beneath targets */}
                      <Text style={s.repHintText}>{repHint}</Text>

                      {/* Row actions cluster (direct and test-accessible) */}
                      <View style={s.rowActions}>
                        {index < currentDay.exercises.length - 1 ? (
                          <Action
                            label={exercise.superset ? "Unlink" : "Superset"}
                            onPress={() =>
                              editRowAt(
                                currentDay.id,
                                currentDay.exercises,
                                index,
                                0,
                                (current, now) =>
                                  updatePlanExercise(
                                    current,
                                    currentDay.id,
                                    index,
                                    { superset: !exercise.superset },
                                    now,
                                  ),
                              )
                            }
                          />
                        ) : null}
                        {index > 0 ? (
                          <Action
                            label="↑"
                            onPress={() => {
                              void hapticLight();
                              editRowAt(
                                currentDay.id,
                                currentDay.exercises,
                                index,
                                -1,
                                (current, now) =>
                                  movePlanExerciseUp(current, currentDay.id, index, now),
                              );
                            }}
                          />
                        ) : null}
                        <Action
                          label="Remove"
                          danger
                          onPress={() => {
                            const targetExercise = exercise;
                            const targetIndex = index;
                            const targetDayId = currentDay.id;
                            editRowAt(
                              currentDay.id,
                              currentDay.exercises,
                              index,
                              1,
                              (current, now) =>
                                removePlanExercise(current, currentDay.id, index, now),
                            );
                            const exerciseName =
                              catalog.find((c) => c.id === targetExercise.exerciseId)?.name ??
                              "Exercise";
                            showUndoToast({
                              message: `${exerciseName} removed`,
                              onUndo: () => {
                                edit((current, now) =>
                                  reinsertPlanExercise(
                                    current,
                                    targetDayId,
                                    targetIndex,
                                    targetExercise,
                                    now,
                                  ),
                                );
                              },
                            });
                          }}
                        />
                      </View>
                    </>
                  )}
                </PlanExerciseRow>
              );
            })}

                {/* Dashed Add exercise row at the end of the day */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add exercise"
                  style={s.addExDashed}
                  onPress={() => setPickFor(currentDay.id)}
                >
                  <Plus size={16} color={F.acc} />
                  <Text style={s.addExDashedText}>Add exercise</Text>
                </Pressable>

                <View style={s.pills}>
                  <Pill label="+ Exercise" onPress={() => setPickFor(currentDay.id)} />
                </View>
              </View>
            </Crossfade>
          ) : null}

            {/* ADD DAY INPUT */}
            <View style={s.gap}>
              <Field
                label="Add a day"
                placeholder="Push, Legs, Day A…"
                value={addDayName}
                onChangeText={setAddDayName}
                returnKeyType="done"
              />
              <Button
                kind="ghost"
                label="Add day"
                onPress={() => void submitDay()}
              />
            </View>

            <Button
              kind="danger"
              label="Delete this plan"
              onPress={() => setConfirmDelete(true)}
            />
          </>
        )}

        {/* REST TIMER & BAR WEIGHT */}
        <View style={s.gap}>
          <Label>Rest timer</Label>
          <Seg
            options={REST_CHOICES}
            value={
              REST_CHOICES.some((entry) => entry.value === settings.restSeconds)
                ? settings.restSeconds
                : 90
            }
            onChange={(restSeconds) =>
              void onSave((current) => ({
                ...current,
                restSeconds: Math.min(MAX_REST_SECONDS, restSeconds),
              }))
            }
          />
          <Text style={s.meta}>Starts after you tick a set. Skipped between supersets.</Text>
          <Label>Barbell weight (kg)</Label>
          <NumberField
            label="Barbell weight"
            decimal
            value={settings.barKg}
            placeholder="20"
            onCommit={(barKg) => void onSave((current) => ({ ...current, barKg }))}
          />
        </View>

        {/* SHEETS */}
        <NewPlanSheet
          visible={newOpen}
          onClose={() => setNewOpen(false)}
          onCreate={create}
        />

        <ExercisePickerSheet
          visible={pickFor !== null}
          catalog={catalog}
          onClose={() => {
            setPickFor(null);
            setSwapExercise(null);
          }}
          onCreate={onCreateExercise}
          onPick={(exercise) => {
            if (swapExercise) {
              const { dayId, index } = swapExercise;
              edit((current, now) =>
                updatePlanExercise(
                  current,
                  dayId,
                  index,
                  {
                    exerciseId: exercise.id,
                    name: exercise.name,
                  },
                  now,
                ),
              );
              setSwapExercise(null);
              setPickFor(null);
              return;
            }

            const dayId = pickFor;
            if (dayId) {
              edit((current, now) =>
                addPlanExercise(current, dayId, planExerciseFor(exercise), now),
              );
            }
            setPickFor(null);
          }}
        />

        <ConfirmSheet
          visible={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          title="Delete this plan?"
          body="Your logged workouts stay. Only the plan is removed."
          confirmLabel="Delete plan"
          onConfirm={() => {
            const id = plan?.id;

            if (id) {
              void onSave((current) => ({
                ...current,
                plans: current.plans.filter((entry) => entry.id !== id),
              }));
            }
          }}
        />

        <DayMenuSheet
          visible={menuDay !== null}
          onClose={() => setMenuDay(null)}
          canMoveUp={plan !== null && plan.days.findIndex((d) => d.id === menuDay) > 0}
          canMoveDown={
            plan !== null &&
            menuDay !== null &&
            plan.days.findIndex((d) => d.id === menuDay) < plan.days.length - 1
          }
          onRename={() => {
            if (menuDay && plan) {
              const day = plan.days.find((d) => d.id === menuDay);
              if (day) setRenameDayTarget({ id: day.id, name: day.name });
            }
          }}
          onDuplicate={() => {
            if (menuDay && plan) {
              edit((current, now) => duplicateDay(current, menuDay, now));
            }
          }}
          onMoveUp={() => {
            if (menuDay) moveDay(menuDay, -1);
          }}
          onMoveDown={() => {
            if (menuDay) moveDay(menuDay, 1);
          }}
          onDelete={() => {
            if (menuDay && plan) {
              const dayIndex = plan.days.findIndex((d) => d.id === menuDay);
              const targetDay = plan.days[dayIndex];
              if (targetDay) {
                const daySchedule: Record<string, string> = {};
                for (const [k, v] of Object.entries(plan.schedule)) {
                  if (v === targetDay.id) daySchedule[k] = v;
                }
                edit((current, now) => removeDay(current, menuDay, now));
                showUndoToast({
                  message: `${targetDay.name} removed`,
                  onUndo: () => {
                    edit((current, now) =>
                      reinsertDay(current, targetDay, dayIndex, daySchedule, now),
                    );
                  },
                });
              }
            }
          }}
        />

        {typeof RenameSheet === "function" && renameDayTarget ? (
          <RenameSheet
            visible={renameDayTarget !== null}
            onClose={() => setRenameDayTarget(null)}
            title="Rename day"
            initial={renameDayTarget.name}
            onSave={(name) => {
              edit((current, now) => renameDay(current, renameDayTarget.id, name, now));
              setRenameDayTarget(null);
            }}
          />
        ) : null}

        {typeof RenameSheet === "function" && renameCustomTarget ? (
          <RenameSheet
            visible={renameCustomTarget !== null}
            onClose={() => setRenameCustomTarget(null)}
            title="Rename everywhere"
            initial={renameCustomTarget.name}
            onSave={async (name) => {
              if (onRenameCustom) {
                await onRenameCustom(renameCustomTarget.id, name);
              }
              if (currentDay) {
                edit((current, now) => ({
                  ...current,
                  days: current.days.map((d) => ({
                    ...d,
                    exercises: d.exercises.map((e) =>
                      e.exerciseId === renameCustomTarget.id ? { ...e, name } : e,
                    ),
                  })),
                  updatedAt: now.toISOString(),
                }));
              }
              setRenameCustomTarget(null);
            }}
          />
        ) : null}

        {typeof SupersetInfoSheet === "function" ? (
          <SupersetInfoSheet
            visible={supersetInfoOpen}
            onClose={() => setSupersetInfoOpen(false)}
          />
        ) : null}

        {typeof PlanExerciseMenuSheet === "function" && exerciseMenu && currentDay ? (
          <PlanExerciseMenuSheet
            visible={exerciseMenu !== null}
            onClose={() => setExerciseMenu(null)}
            isSuperset={!!currentDay.exercises[exerciseMenu.index]?.superset}
            canMoveUp={exerciseMenu.index > 0}
            canMoveDown={exerciseMenu.index < currentDay.exercises.length - 1}
            isCustom={
              !!custom.find(
                (c) => c.id === currentDay.exercises[exerciseMenu.index]?.exerciseId,
              )
            }
            onSwap={() => {
              setSwapExercise(exerciseMenu);
              setPickFor(exerciseMenu.dayId);
            }}
            onToggleSuperset={() => {
              const idx = exerciseMenu.index;
              const ex = currentDay.exercises[idx];
              if (ex) {
                editRowAt(currentDay.id, currentDay.exercises, idx, 0, (current, now) =>
                  updatePlanExercise(
                    current,
                    currentDay.id,
                    idx,
                    { superset: !ex.superset },
                    now,
                  ),
                );
              }
            }}
            onMoveUp={() => {
              const idx = exerciseMenu.index;
              editRowAt(currentDay.id, currentDay.exercises, idx, -1, (current, now) =>
                movePlanExerciseUp(current, currentDay.id, idx, now),
              );
            }}
            onMoveDown={() => {
              const idx = exerciseMenu.index;
              editRowAt(currentDay.id, currentDay.exercises, idx, 1, (current, now) =>
                movePlanExerciseDown(current, currentDay.id, idx, now),
              );
            }}
            onRenameEverywhere={() => {
              const ex = currentDay.exercises[exerciseMenu.index];
              if (ex) {
                setRenameCustomTarget({ id: ex.exerciseId, name: ex.name });
              }
            }}
            onSupersetInfo={() => setSupersetInfoOpen(true)}
            onRemove={() => {
              const idx = exerciseMenu.index;
              const targetExercise = currentDay.exercises[idx];
              if (!targetExercise) return;
              const targetDayId = currentDay.id;
              editRowAt(currentDay.id, currentDay.exercises, idx, 1, (current, now) =>
                removePlanExercise(current, currentDay.id, idx, now),
              );
              const exerciseName =
                catalog.find((c) => c.id === targetExercise.exerciseId)?.name ?? "Exercise";
              showUndoToast({
                message: `${exerciseName} removed`,
                onUndo: () => {
                  edit((current, now) =>
                    reinsertPlanExercise(current, targetDayId, idx, targetExercise, now),
                  );
                },
              });
            }}
          />
        ) : null}
      </View>
    </DraftScope>
  );
}

function PlanExerciseRow({
  children,
  inSuperset,
  onMoveUp,
  onMoveDown,
}: {
  children: (panHandlers: object, isDragging: boolean) => React.ReactNode;
  inSuperset: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const [isDragging, setIsDragging] = useState(false);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 8,
      onPanResponderGrant: () => {
        setIsDragging(true);
        void hapticLight();
        Animated.spring(scaleAnim, {
          toValue: 1.02,
          damping: 18,
          stiffness: 220,
          useNativeDriver: true,
        }).start();
      },
      onPanResponderRelease: (_, gesture) => {
        setIsDragging(false);
        void hapticLight();
        Animated.spring(scaleAnim, {
          toValue: 1,
          damping: 18,
          stiffness: 220,
          useNativeDriver: true,
        }).start();

        if (gesture.dy < -35 && onMoveUp) {
          onMoveUp();
        } else if (gesture.dy > 35 && onMoveDown) {
          onMoveDown();
        }
      },
      onPanResponderTerminate: () => {
        setIsDragging(false);
        Animated.spring(scaleAnim, {
          toValue: 1,
          damping: 18,
          stiffness: 220,
          useNativeDriver: true,
        }).start();
      },
    }),
  ).current;

  return (
    <Reanimated.View layout={listLayout}>
      <Animated.View
        style={[
          s.exRow,
          inSuperset && s.exRowSuperset,
          {
            transform: [{ scale: scaleAnim }],
            zIndex: isDragging ? 10 : 1,
            elevation: isDragging ? 6 : 0,
          },
        ]}
      >
        {children(panResponder.panHandlers, isDragging)}
      </Animated.View>
    </Reanimated.View>
  );
}

function Action({
  label,
  onPress,
  danger,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={s.actionBtn}
    >
      <Text style={[s.action, danger ? s.actionRemove : s.actionSuperset]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { gap: 18 },
  gap: { gap: 14 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  meta: { color: Q.color.mute, fontSize: 13, fontFamily: Q.font.sansRegular },
  dayPickerContainer: { marginHorizontal: -4 },
  dayStrip: { flexDirection: "row", gap: 16, paddingHorizontal: 4, paddingVertical: 4 },
  dayTab: {
    flexDirection: "column",
    alignItems: "center",
    paddingHorizontal: 8,
    minHeight: 44,
    justifyContent: "center",
  },
  tabDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginBottom: 6,
  },
  dayTabText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    fontWeight: "500",
    color: Q.color.mute,
  },
  dayTabTextActive: {
    color: Q.color.ink,
    fontWeight: "600",
  },
  weekdayRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginVertical: 12,
  },
  weekdayToggle: {
    flexDirection: "column",
    alignItems: "center",
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
  },
  weekdayText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    fontWeight: "500",
    color: Q.color.mute,
  },
  weekdayTextSelected: {
    color: Q.color.ink,
    fontWeight: "600",
  },
  dayHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  dayName: {
    color: Q.color.ink,
    fontFamily: Q.font.displayMedium,
    fontSize: 26,
    fontWeight: "500",
    flex: 1,
    paddingVertical: 4,
  },
  menuBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  menuIcon: { color: Q.color.mute, fontSize: 20 },
  exRow: {
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    gap: 10,
  },
  exRowSuperset: {
    borderLeftWidth: 3,
    borderLeftColor: Q.accent.ember,
    paddingLeft: 10,
  },
  supersetTagRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  supersetBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  supersetBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    color: Q.accent.ember,
    letterSpacing: 0.8,
  },
  supersetHelpLink: {
    fontSize: 12,
    color: Q.color.mute,
  },
  exHeaderLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  indexBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  indexBadgeText: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    fontWeight: "500",
    color: Q.color.mute,
  },
  nameWrapper: {
    flex: 1,
  },
  exName: {
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
    fontSize: 16,
    fontWeight: "500",
  },
  muscleLine: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 2,
  },
  rowMenuBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  targets: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  times: { color: Q.color.mute, fontSize: 13 },
  reps: {
    width: 68,
    height: 44,
    borderRadius: 12,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    color: Q.color.ink,
    textAlign: "center",
    fontSize: 15,
    fontFamily: Q.font.sansMedium,
    fontWeight: "500",
  },
  failBtn: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    backgroundColor: "transparent",
    justifyContent: "center",
    alignItems: "center",
  },
  failBtnActive: {
    borderColor: Q.accent.ember,
  },
  failBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: Q.color.mute,
    fontFamily: Q.font.sansSemiBold,
  },
  failBtnTextActive: {
    color: Q.accent.ember,
  },
  unitText: {
    fontSize: 13,
    color: Q.color.mute,
    fontWeight: "500",
    fontFamily: Q.font.sansRegular,
  },
  repHintText: {
    fontSize: 11,
    color: Q.color.mute,
    marginTop: -2,
    fontFamily: Q.font.sansRegular,
  },
  rowActions: {
    flexDirection: "row",
    gap: 18,
    marginTop: 4,
  },
  actionBtn: {
    minHeight: 44,
    justifyContent: "center",
  },
  action: {
    fontSize: 13,
    fontFamily: Q.font.sansSemiBold,
    fontWeight: "600",
  },
  actionSuperset: {
    color: Q.accent.ember,
  },
  actionRemove: {
    color: Q.color.mute,
  },
  textLinkBtn: {
    minHeight: 44,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  textLink: {
    fontSize: 13,
    fontFamily: Q.font.sansSemiBold,
    fontWeight: "600",
    color: Q.color.mute,
  },
  addExDashed: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: Q.color.lineStrong,
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 8,
  },
  addExDashedText: {
    fontFamily: Q.font.sansSemiBold,
    fontSize: 14,
    fontWeight: "600",
    color: Q.accent.ember,
  },
  libraryContainer: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  libraryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  backBtn: {
    marginRight: 12,
  },
  libraryHeaderTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    color: Q.color.ink,
  },
  libraryModule: {
    fontSize: 13,
    color: Q.accent.ember,
    fontWeight: "600",
  },
  exercisesLinkBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  exercisesLinkText: {
    fontSize: 13,
    color: Q.color.ink,
    textDecorationLine: "underline",
    fontWeight: "500",
  },
});
