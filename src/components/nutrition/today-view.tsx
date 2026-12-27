import * as Haptics from "expo-haptics";
import {
  ArrowUp,
  Pencil,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  EditEntrySheet,
  ManualSheet,
  ReviewSheet,
} from "@/components/nutrition/log-sheets";
import {
  CardioSheet,
  DayPickerSheet,
  MicrosSheet,
  SavedSheet,
  SuggestionsSheet,
} from "@/components/nutrition/more-sheets";
import { CardioSection, DateNavigator } from "@/components/ds";
import { SummaryCard } from "@/components/nutrition/summary-card";
import { computeSummaryCardViewModel } from "@/components/nutrition/summary-card-view-model";
import {
  Button,
  Field,
  NCard,
  Sheet,
  fmtInt,
  tap,
} from "@/components/nutrition/nourish-ui";
import { accentOutline, Q } from "@/constants/quiet";
import { N, NSerif } from "@/constants/nourish-theme";
import { RecentFoods } from "@/components/nutrition/recent-foods";
import { recentFoods, recentFoodToDraft } from "@/services/nourish/recent-foods";
import { useFoodLogger } from "@/hooks/use-food-logger";
import type { useNourish } from "@/hooks/use-nourish";
import { useTodayKey } from "@/hooks/use-today-key";
import { dayTitle } from "@/services/nourish/format";
import { getActivePhase, phaseProgress } from "@/storage/repositories/phases";
import type { NourishTargetPhase } from "@/types/phases";
import { slotOfMeal, timeOfDay } from "@/services/nourish/slots";
import { savedFoodToDraft } from "@/services/nourish/resolve-log";
import { normalizeFoodName } from "@/services/food-db";
import {
  catalogCandidates,
  suggestProteinOptions,
  type Suggestion,
  type SuggestionCandidate,
} from "@/services/nourish/suggestions";
import {
  groupIntoOccasions,
  type EatingOccasion,
} from "@/services/nourish/timeline-occasions";
import {
  getOccasionTitles,
  setOccasionTitle,
  type OccasionTitlesMap,
} from "@/storage/repositories/occasion-titles";
import {
  extractFoodUnit,
  isItemSaved,
  isSavedMeal,
  type SavedFood,
} from "@/storage/repositories/saved-foods";
import type { Meal, MealSlot } from "@/types/gymos";
import { pickMicronutrients } from "@/types/gymos";
import type { DraftItem, FeelValue } from "@/types/nourish";
import {
  addDaysToKey,
  dateKeyFromTimestamp,
  getTodayKey,
} from "@/utils/date";
import { showToast, showUndoToast } from "@/utils/toast";

const SATIETY_OPTIONS: readonly { value: FeelValue; label: string }[] = [
  { value: 1, label: "Very light" },
  { value: 1, label: "Light" },
  { value: 2, label: "Good" },
  { value: 3, label: "Heavy" },
  { value: 3, label: "Stuffed" },
];

type Nourish = ReturnType<typeof useNourish>;

export function TodayView({ nourish }: { nourish: Nourish }) {
  const { data, model, actions, records, weightKg } = nourish;
  const todayKey = useTodayKey();
  // null follows "today" (so it rolls over at midnight); a string is a past
  // day the user deliberately navigated to and stays put.
  const [picked, setPicked] = useState<string | null>(null);
  const [activeGoalBlock, setActiveGoalBlock] = useState<NourishTargetPhase | null>(null);

  useEffect(() => {
    let mounted = true;
    void getActivePhase("nourish")
      .then((phase) => {
        if (mounted) setActiveGoalBlock(phase?.domain === "nourish" ? phase : null);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  const [dayPickerOpen, setDayPickerOpen] = useState(false);
  const dayKey = picked ?? todayKey;
  const [input, setInput] = useState("");
  const [cardioText, setCardioText] = useState<string | null>(null);
  const [microsOpen, setMicrosOpen] = useState(false);
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [editing, setEditing] = useState<Meal | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [occasionTitles, setOccasionTitles] = useState<OccasionTitlesMap>({});
  const [renamingOccasion, setRenamingOccasion] = useState<EatingOccasion | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [savingMealOccasion, setSavingMealOccasion] = useState<EatingOccasion | null>(null);
  const [excludedMealIds, setExcludedMealIds] = useState<Set<string>>(() => new Set());
  const [saveMealName, setSaveMealName] = useState("");
  const [saveMealBusy, setSaveMealBusy] = useState(false);
  const [selectedFeelLabels, setSelectedFeelLabels] = useState<Record<string, string>>({});
  const [expandedFeelIds, setExpandedFeelIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    void getOccasionTitles().then((titles) => {
      if (active && Object.keys(titles).length > 0) {
        setOccasionTitles(titles);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const insets = useSafeAreaInsets();
  const BASE_DOCK_BOTTOM = 0;

  const dockBottomAnim = useRef(new Animated.Value(BASE_DOCK_BOTTOM)).current;
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const keyboardOpenRef = useRef(false);
  const currentKeyboardHeight = useRef(0);
  const initialLayoutHeight = useRef(0);
  const currentLayoutHeight = useRef(0);
  const [dockHeight, setDockHeight] = useState(56);

  const updateDockPosition = useCallback(
    (kbHeight: number, duration: number) => {
      if (kbHeight <= 0) {
        keyboardOpenRef.current = false;
        setKeyboardOpen(false);
        Animated.timing(dockBottomAnim, {
          toValue: BASE_DOCK_BOTTOM,
          duration: duration || 200,
          useNativeDriver: false,
        }).start();
        return;
      }

      keyboardOpenRef.current = true;
      setKeyboardOpen(true);
      currentKeyboardHeight.current = kbHeight;

      // How much the container layout already shrank (e.g. adjustResize / window resize)
      const layoutReserved = Math.max(
        0,
        (initialLayoutHeight.current || 0) - (currentLayoutHeight.current || 0),
      );

      // Remaining distance from container bottom to keyboard top
      const uncompensated = Math.max(0, kbHeight - layoutReserved);

      // Dock bottom edge sits directly on keyboard top with an 8dp gap max (like WhatsApp).
      // If layout already resized (uncompensated === 0), sits at 8dp from container bottom.
      const targetBottom = uncompensated + 8;

      Animated.timing(dockBottomAnim, {
        toValue: targetBottom,
        duration: duration || 200,
        useNativeDriver: false,
      }).start();
    },
    [BASE_DOCK_BOTTOM, dockBottomAnim],
  );

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const frameEvent = Platform.OS === "ios" ? "keyboardWillChangeFrame" : "keyboardDidChangeFrame";

    const handleShow = (e: any) => {
      const h = e.endCoordinates?.height || 0;
      updateDockPosition(h, e.duration || 180);
    };

    const handleHide = (e: any) => {
      updateDockPosition(0, e?.duration || 180);
    };

    const showSub = Keyboard.addListener(showEvent, handleShow);
    const hideSub = Keyboard.addListener(hideEvent, handleHide);
    const frameSub = Keyboard.addListener(frameEvent, handleShow);

    return () => {
      showSub.remove();
      hideSub.remove();
      frameSub.remove();
    };
  }, [updateDockPosition]);

  const day = model(dayKey);
  const prevKey = addDaysToKey(dayKey, -1);
  const prevMeals = records?.get(prevKey)?.meals ?? [];

  const prevCaloriesRef = useRef<number | null>(null);

  useEffect(() => {
    if (!day || process.env.NODE_ENV === "test") return;
    const currentKcal = day.totals.calories;
    const budget = day.budget;

    if (
      prevCaloriesRef.current !== null &&
      budget > 0 &&
      prevCaloriesRef.current < budget &&
      currentKcal >= budget
    ) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    prevCaloriesRef.current = currentKcal;
  }, [day]);

  const filled = useMemo(
    () =>
      new Set<MealSlot>(
        (day?.meals ?? []).map((meal) => slotOfMeal(meal)),
      ),
    [day],
  );

  const occasions = useMemo(
    () => groupIntoOccasions(day?.meals ?? [], occasionTitles, day?.feel),
    [day?.meals, occasionTitles, day?.feel],
  );

  const handleSaveOccasionTitle = useCallback(
    async (newTitle: string) => {
      if (!renamingOccasion) return;
      const id = renamingOccasion.id;
      await setOccasionTitle(id, newTitle);
      setOccasionTitles((prev) => {
        const next = { ...prev };
        if (!newTitle.trim()) {
          delete next[id];
        } else {
          next[id] = newTitle.trim();
        }
        return next;
      });
      setRenamingOccasion(null);
    },
    [renamingOccasion],
  );

  const loggedDayKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!records) return keys;
    for (const [k, r] of records.entries()) {
      if ((r.meals?.length ?? 0) > 0) {
        keys.add(k);
      }
    }
    return keys;
  }, [records]);

  // Resolved from the clock at tap time, never from render state, so a stale
  // render can't file a new entry under yesterday. A picked past day stays.
  const resolveDay = useCallback(() => {
    const now = getTodayKey();
    const wanted = picked ?? now;

    return wanted < now ? wanted : now;
  }, [picked]);

  const openCardio = useCallback((text: string) => {
    setInput("");
    setCardioText(text);
  }, []);

  const logger = useFoodLogger({
    dayKey,
    resolveDay,
    saved: data?.saved ?? [],
    filled,
    save: actions.logDraft,
    onCardioText: openCardio,
  });

  const recent = useMemo(() => recentFoods(
    records ? [...records.values()].flatMap((record) => record.meals) : [], dayKey,
  ), [records, dayKey]);

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!data || !day || !ideasOpen) return [];

    const usual: SuggestionCandidate[] = data.saved
      .filter((food) => !isSavedMeal(food))
      .map((food) => ({
        name: food.name,
        qty: food.qty ?? "1 serving",
        calories: food.calories ?? 0,
        protein: food.protein ?? 0,
        carbs: food.carbs ?? 0,
        fat: food.fat ?? 0,
        origin: "saved" as const,
      }));

    return suggestProteinOptions({
      gapGrams: day.proteinGap,
      kcalLeft: day.remaining,
      prefs: data.settings.prefs,
      candidates: [...usual, ...catalogCandidates()],
    });
  }, [data, day, ideasOpen]);

  if (!data || !day) {
    return (
      <View style={s.loading}>
        <Text style={s.mute}>Loading…</Text>
      </View>
    );
  }

  const { totals, targets } = day;
  const uncertainty = Math.round(totals.uncertainty / 10) * 10;

  const summaryVm = computeSummaryCardViewModel({
    eatenKcal: totals.calories,
    budgetKcal: day.budget,
    burnedKcal: day.burnKcal,
    uncertainty: uncertainty > 0 ? uncertainty : undefined,
    macrosEaten: {
      protein: totals.protein,
      carbs: totals.carbs,
      fat: totals.fat,
    },
    macroTargets: {
      protein: targets.protein,
      carbs: targets.carbs,
      fat: targets.fat,
    },
  });

  function stepDay(delta: number) {
    const next = addDaysToKey(dayKey, delta);

    setPicked(next < todayKey ? next : null);
  }

  /** Copy the day before the one being logged to, resolved at tap time. */
  function repeatPrevious() {
    const target = resolveDay();
    const source = records?.get(addDaysToKey(target, -1))?.meals ?? [];

    if (source.length > 0) void actions.repeatInto(source, target);
  }

  async function send() {
    const handled = await logger.submit(input);

    if (handled) setInput("");
  }

  function logSuggestion(suggestion: Suggestion) {
    const item: DraftItem = {
      name: suggestion.name,
      qty: suggestion.qty,
      calories: suggestion.calories,
      protein: suggestion.protein,
      carbs: suggestion.carbs,
      fat: suggestion.fat,
      confidence: suggestion.origin === "saved" ? 0.9 : 0.85,
      multiplier: 1,
      source: suggestion.origin === "saved" ? "saved" : "catalog",
    };

    setIdeasOpen(false);
    logger.openReview([item]);
  }

  function logFromSaved(food: SavedFood) {
    setSavedOpen(false);

    if (isSavedMeal(food)) {
      void actions.logSaved(food, resolveDay());
    } else {
      logger.openReview([savedFoodToDraft(food)]);
    }
  }

  async function handleBookmarkMeal(meal: Meal) {
    tap();
    const targetName = normalizeFoodName(meal.name);
    const targetUnit = extractFoodUnit(meal.qty);
    const existingSaved = data?.saved?.find(
      (saved) =>
        !isSavedMeal(saved) &&
        !saved.recipe &&
        normalizeFoodName(saved.name) === targetName &&
        extractFoodUnit(saved.qty) === targetUnit,
    );

    if (existingSaved) {
      const macrosDiffer =
        Math.round(existingSaved.calories ?? 0) !== Math.round(meal.calories ?? 0) ||
        Math.round(existingSaved.protein ?? 0) !== Math.round(meal.protein ?? 0) ||
        Math.round(existingSaved.carbs ?? 0) !== Math.round(meal.carbs ?? 0) ||
        Math.round(existingSaved.fat ?? 0) !== Math.round(meal.fat ?? 0);

      const doRemove = async () => {
        await actions.removeSaved(existingSaved.id);
        showUndoToast({
          message: `Removed ${meal.name} from Saved foods`,
          onUndo: async () => {
            await actions.restoreSaved(existingSaved);
          },
        });
      };

      if (macrosDiffer) {
        Alert.alert(
          "Update saved food?",
          `Logged macros (${Math.round(meal.calories ?? 0)} kcal, ${Math.round(meal.protein ?? 0)}g protein) differ from your saved food (${Math.round(existingSaved.calories ?? 0)} kcal, ${Math.round(existingSaved.protein ?? 0)}g protein).`,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Remove from Saved",
              style: "destructive",
              onPress: () => void doRemove(),
            },
            {
              text: "Update Saved Food",
              onPress: async () => {
                const updated = await actions.updateSavedFood(existingSaved.id, {
                  calories: meal.calories ?? 0,
                  protein: meal.protein ?? 0,
                  carbs: meal.carbs ?? 0,
                  fat: meal.fat ?? 0,
                  ...pickMicronutrients(meal),
                  qty: meal.qty,
                });
                if (updated) {
                  showToast(`Updated ${meal.name} in Saved foods`, "success");
                }
              },
            },
          ],
        );
        return;
      }

      await doRemove();
      return;
    }

    const ok = await actions.createSavedFood(
      meal.name,
      {
        calories: meal.calories ?? 0,
        protein: meal.protein ?? 0,
        carbs: meal.carbs ?? 0,
        fat: meal.fat ?? 0,
        ...pickMicronutrients(meal),
      },
      undefined,
      { qty: meal.qty },
    );
    if (ok) {
      showUndoToast({
        message: `Saved ${meal.name} to Saved foods`,
        onUndo: async () => {
          const currentSaved = data?.saved ?? [];
          const added = currentSaved.find(
            (s) =>
              !isSavedMeal(s) &&
              !s.recipe &&
              normalizeFoodName(s.name) === targetName &&
              extractFoodUnit(s.qty) === targetUnit,
          );
          if (added) {
            await actions.removeSaved(added.id);
          }
        },
      });
    }
  }

  async function handleSaveMeal() {
    if (!savingMealOccasion || !saveMealName.trim() || saveMealBusy) return;
    const includedMeals = savingMealOccasion.meals.filter(
      (item) => !excludedMealIds.has(item.id),
    );
    if (includedMeals.length === 0) return;
    setSaveMealBusy(true);
    try {
      const saved = await actions.saveMealWithItems(
        saveMealName.trim(),
        includedMeals,
        savingMealOccasion.slot,
      );
      if (saved) {
        showToast("Saved to Kitchen › Meals", "success");
        setSavingMealOccasion(null);
        setExcludedMealIds(new Set());
      }
    } catch {
      showToast("Couldn't save meal");
    } finally {
      setSaveMealBusy(false);
    }
  }

  return (
    <View
      style={s.fill}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (h > 0) {
          if (
            initialLayoutHeight.current === 0 ||
            (!keyboardOpenRef.current && h > initialLayoutHeight.current)
          ) {
            initialLayoutHeight.current = h;
          }
          currentLayoutHeight.current = h;
          if (keyboardOpenRef.current && currentKeyboardHeight.current > 0) {
            updateDockPosition(currentKeyboardHeight.current, 150);
          }
        }
      }}
    >
      <ScrollView
        contentContainerStyle={[
          s.scroll,
          {
            paddingBottom:
              Math.max(
                160,
                dockHeight +
                  (keyboardOpen ? 8 : insets.bottom || 0) +
                  48,
              ),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <DateNavigator
          dateKey={dayKey}
          todayKey={todayKey}
          onStep={stepDay}
          onOpenCalendar={() => setDayPickerOpen(true)}
          onBackToToday={() => setPicked(null)}
          accentColor={N.acc}
        />

        <SummaryCard
          vm={summaryVm}
          onOpenMicros={() => setMicrosOpen(true)}
        />

        <Text style={s.goalBlockStrip}>
          {activeGoalBlock
            ? (() => {
                const prog = phaseProgress(activeGoalBlock, todayKey);
                return todayKey > activeGoalBlock.endDate
                  ? `Goal block ended (${activeGoalBlock.title}) · Maintenance default in Me`
                  : `${activeGoalBlock.title} · Week ${prog.currentWeek}/${prog.totalWeeks} · ends ${activeGoalBlock.endDate}`;
              })()
            : "Maintenance (default) — set a deficit or bulk block in Me"}
        </Text>



        {occasions.map((occasion) => {
          const { meals: entries, totals: occasionTotals, slot, title, id } = occasion;

          return (
            <View key={id} style={s.section}>
              <View style={s.sectionHead}>
                <View style={s.sectionTitleRow}>
                  <View style={s.sectionTitleWrap}>
                    <Text style={s.sectionTitle}>{title}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Rename ${title}`}
                      hitSlop={8}
                      onPress={() => {
                        tap();
                        setRenamingOccasion(occasion);
                        setRenameInput(title);
                      }}
                      style={s.renameBtn}
                    >
                      <Pencil size={16} color={Q.color.mute} />
                    </Pressable>
                  </View>
                  <View style={s.sectionRightWrap}>
                    <Text style={s.sectionSub}>
                      {fmtInt(occasionTotals.calories)} kcal · {Math.round(occasionTotals.protein)}g protein
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Save ${title} as meal`}
                      hitSlop={10}
                      onPress={() => {
                        tap();
                        setSavingMealOccasion(occasion);
                        setExcludedMealIds(new Set());
                        setSaveMealName(title);
                      }}
                      style={s.saveMealHeaderBtn}
                    >
                      <Text style={s.saveMealText}>Save meal</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
              <NCard style={s.rows}>
                {entries.map((meal, index) => (
                  <EntryRow
                    key={meal.id}
                    meal={meal}
                    last={index === entries.length - 1}
                    isSaved={isItemSaved(meal, data?.saved)}
                    onPress={() => setEditing(meal)}
                    onBookmark={() => void handleBookmarkMeal(meal)}
                  />
                ))}
                {(() => {
                  const currentFeel = occasion.feel ?? day.feel[id] ?? day.feel[slot];
                  const activeLabel =
                    selectedFeelLabels[id] ??
                    (currentFeel === 1
                      ? "Light"
                      : currentFeel === 2
                        ? "Good"
                        : currentFeel === 3
                          ? "Heavy"
                          : undefined);
                  const isExpanded = Boolean(expandedFeelIds[id]) || !activeLabel;

                  if (!isExpanded && activeLabel) {
                    return (
                      <View style={s.feelBar}>
                        <View style={s.feelLinks}>
                          <Text style={s.feelPrompt}>Felt after meal</Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Feeling: ${activeLabel}. Tap to change`}
                            hitSlop={6}
                            onPress={() => {
                              tap();
                              setExpandedFeelIds((prev) => ({
                                ...prev,
                                [id]: true,
                              }));
                            }}
                            style={s.feelCollapsedChip}
                          >
                            <Text style={s.feelCollapsedChipText}>
                              {activeLabel} · Change
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  }

                  return (
                    <View style={s.feelBar}>
                      <Text style={s.feelPrompt}>How did it feel?</Text>
                      <View style={s.feelLinks}>
                        {SATIETY_OPTIONS.map((item) => {
                          const active = activeLabel === item.label;

                          return (
                            <Pressable
                              key={item.label}
                              accessibilityRole="button"
                              accessibilityLabel={item.label}
                              hitSlop={6}
                              onPress={() => {
                                tap();
                                setSelectedFeelLabels((prev) => ({
                                  ...prev,
                                  [id]: item.label,
                                }));
                                setExpandedFeelIds((prev) => ({
                                  ...prev,
                                  [id]: false,
                                }));
                                void actions.setFeel(dayKey, id, item.value);
                              }}
                              style={s.feelLink}
                            >
                              <View
                                style={[
                                  s.feelDot,
                                  active && s.feelDotActive,
                                ]}
                              />
                              <Text
                                style={[
                                  s.feelLinkText,
                                  active && s.feelLinkTextActive,
                                ]}
                              >
                                {item.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  );
                })()}
              </NCard>
            </View>
          );
        })}

        <View style={s.section}>
          <CardioSection
            entries={day.burn}
            cardStyle={false}
            accentColor={Q.accent.sage}
            emptyText="Log cardio to add part of it back to today’s budget."
            onAddPress={() => {
              tap();
              setCardioText("");
            }}
            onRemovePress={(entry) => {
              tap();
              const cardioLogs = data?.cardio[dayKey] ?? [];
              const targetLog = cardioLogs.find((b) => b.id === entry.id);
              const targetIndex = cardioLogs.findIndex((b) => b.id === entry.id);
              if (!targetLog) return;
              void actions.removeCardio(dayKey, entry.id).then((ok) => {
                if (ok) {
                  showUndoToast({
                    message: `${targetLog.name} removed`,
                    onUndo: () => {
                      void actions.restoreCardio(dayKey, targetLog, targetIndex);
                    },
                  });
                }
              });
            }}
          />
        </View>
      </ScrollView>

      <Animated.View
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - dockHeight) > 1) {
            setDockHeight(h);
          }
        }}
        style={[
          s.dockWrapper,
          {
            bottom: dockBottomAnim,
          },
        ]}
      >
        {input.trim() === "" && !keyboardOpen && (
          <RecentFoods foods={recent} disabled={logger.busy} onSelect={(food) => {
            tap();
            logger.openReview([recentFoodToDraft(food)], { notice: "From your previous log. Check the portion before saving." });
          }} />
        )}
        {/* Quick action links row */}
        <View style={s.dockLinks}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Saved"
            onPress={() => setSavedOpen(true)}
            hitSlop={8}
          >
            <Text style={s.dockLinkText}>Saved</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add manually"
            onPress={() => logger.openManual()}
            hitSlop={8}
          >
            <Text style={s.dockLinkText}>Add food</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Eating out"
            onPress={() => logger.setEatingOut(!logger.eatingOut)}
            hitSlop={8}
          >
            <Text
              style={[
                s.dockLinkText,
                logger.eatingOut && s.dockLinkTextActive,
              ]}
            >
              Eating out
            </Text>
          </Pressable>

          {prevMeals.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Repeat ${dayTitle(prevKey, todayKey).toLowerCase()}`}
              onPress={repeatPrevious}
              hitSlop={8}
            >
              <Text style={s.dockLinkSecondary}>
                {`Repeat ${dayTitle(prevKey, todayKey).toLowerCase()}`}
              </Text>
            </Pressable>
          )}

          {day.proteinGap > 0 && day.meals.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${Math.round(day.proteinGap)}g protein to go`}
              onPress={() => setIdeasOpen(true)}
              hitSlop={8}
            >
              <Text style={s.dockLinkSecondary}>
                {`${Math.round(day.proteinGap)}g protein to go`}
              </Text>
            </Pressable>
          )}
        </View>
        {logger.eatingOut ? (
          <Text style={[s.mute, { marginBottom: 8, paddingHorizontal: 4 }]}>
            Eating out on — marks your next log as a rough estimate (wider ±range).
          </Text>
        ) : null}

        <View style={s.dock}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Log anything: 2 rotis, dal, paneer bhurji"
            placeholderTextColor={Q.color.mute}
            selectionColor={Q.accent.sage}
            style={s.dockInput}
            multiline
            editable={!logger.busy}
            accessibilityLabel="Log food or cardio"
          />
          <Pressable
            accessibilityLabel="Log"
            accessibilityRole="button"
            accessibilityState={{ disabled: logger.busy || input.trim() === "" }}
            disabled={logger.busy || input.trim() === ""}
            onPress={() => {
              tap();
              void send();
            }}
            style={[s.send, (logger.busy || input.trim() === "") && s.sendOff]}
          >
            <ArrowUp size={18} color={Q.color.bg} strokeWidth={2} />
          </Pressable>
        </View>
      </Animated.View>

      <ReviewSheet logger={logger} />
      <ManualSheet logger={logger} />
      <EditEntrySheet
        meal={editing}
        initialSlot={editing ? slotOfMeal(editing) : "Snacks"}
        initialAt={editing ? (timeOfDay(editing.timestamp) ?? "") : ""}
        busy={editBusy}
        onClose={() => setEditing(null)}
        onSave={(factor, slot, at, macros, name, qty) => {
          if (!editing) return;

          setEditBusy(true);
          void actions
            .editEntry(editing, {
              factor,
              slot,
              at,
              macros,
              name,
              qty,
              // The entry's own persisted day, not the one on screen, so an
              // edit left open across midnight can't move it.
              dayKey: dateKeyFromTimestamp(editing.timestamp) ?? dayKey,
            })
            .then((ok) => {
              if (ok) setEditing(null);
            })
            .finally(() => setEditBusy(false));
        }}
        onDelete={() => {
          if (!editing) return;
          const targetMeal = editing;
          setEditing(null);
          void actions.removeEntry(targetMeal.id).then((ok) => {
            if (ok) {
              showUndoToast({
                message: `${targetMeal.name} deleted`,
                onUndo: () => {
                  void actions.restoreEntry(targetMeal);
                },
              });
            }
          });
        }}
      />
      <CardioSheet
        visible={cardioText !== null}
        onClose={() => setCardioText(null)}
        initialText={cardioText ?? ""}
        weightKg={weightKg}
        onSave={(entry) => actions.addCardio(resolveDay(), entry)}
      />
      <MicrosSheet
        visible={microsOpen}
        onClose={() => setMicrosOpen(false)}
        totals={totals}
      />
      <SuggestionsSheet
        visible={ideasOpen}
        onClose={() => setIdeasOpen(false)}
        suggestions={suggestions}
        gapGrams={day.proteinGap}
        onLog={logSuggestion}
      />
      <SavedSheet
        visible={savedOpen}
        onClose={() => setSavedOpen(false)}
        foods={data.saved}
        onLog={logFromSaved}
        onDelete={(food) => {
          void actions.removeSaved(food.id).then((ok) => {
            if (ok) {
              showUndoToast({
                message: `${food.name} removed`,
                onUndo: () => {
                  void actions.restoreSaved(food);
                },
              });
            }
          });
        }}
      />
      <DayPickerSheet
        visible={dayPickerOpen}
        onClose={() => setDayPickerOpen(false)}
        selectedKey={dayKey}
        todayKey={todayKey}
        loggedDayKeys={loggedDayKeys}
        onSelectDay={(key) => setPicked(key === todayKey ? null : key)}
      />
      <Sheet
        visible={renamingOccasion !== null}
        onClose={() => setRenamingOccasion(null)}
        title="Rename occasion"
        footer={
          <Button
            label="Save title"
            kind="primary"
            onPress={() => void handleSaveOccasionTitle(renameInput)}
          />
        }
      >
        <View style={{ gap: 12, paddingBottom: 16 }}>
          <Field
            label="Occasion title"
            value={renameInput}
            onChangeText={setRenameInput}
            placeholder="e.g. Pre-workout, Post-workout, Late snack"
            autoFocus
          />
        </View>
      </Sheet>
      <Sheet
        visible={savingMealOccasion !== null}
        onClose={() => {
          setSavingMealOccasion(null);
          setExcludedMealIds(new Set());
        }}
        title="Save meal"
        footer={(() => {
          const keptCount = savingMealOccasion
            ? savingMealOccasion.meals.filter((m) => !excludedMealIds.has(m.id)).length
            : 0;
          return (
            <Button
              label={
                keptCount === 0
                  ? "Select at least 1 item"
                  : `Save ${keptCount} ${keptCount === 1 ? "item" : "items"}`
              }
              kind="primary"
              onPress={() => void handleSaveMeal()}
              disabled={saveMealBusy || !saveMealName.trim() || keptCount === 0}
            />
          );
        })()}
      >
        <View style={{ gap: 14, paddingBottom: 16 }}>
          <Field
            label="Meal name"
            value={saveMealName}
            onChangeText={setSaveMealName}
            placeholder="e.g. My Breakfast"
            autoFocus
          />
          {savingMealOccasion && (
            <View style={s.saveMealItemsContainer}>
              <Text style={s.saveMealItemsHeader}>
                Included items (
                {savingMealOccasion.meals.filter((m) => !excludedMealIds.has(m.id)).length}
                {" of "}
                {savingMealOccasion.meals.length}) — tap to remove or restore
              </Text>
              <View style={s.saveMealItemsList}>
                {savingMealOccasion.meals.map((item, idx) => {
                  const excluded = excludedMealIds.has(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: !excluded }}
                      accessibilityLabel={`${excluded ? "Include" : "Exclude"} ${item.name}`}
                      onPress={() => {
                        tap();
                        setExcludedMealIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          return next;
                        });
                      }}
                      style={[
                        s.saveMealItemRow,
                        idx < savingMealOccasion.meals.length - 1 && s.saveMealItemBorder,
                        excluded && { opacity: 0.45 },
                      ]}
                    >
                      <Text
                        style={[
                          s.saveMealItemName,
                          excluded && { textDecorationLine: "line-through" },
                        ]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                      <Text style={s.saveMealItemMeta}>
                        {excluded
                          ? "Removed · tap to add"
                          : `${item.qty ?? "1 serving"} · ${fmtInt(item.calories ?? 0)} kcal  ×`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      </Sheet>
    </View>
  );
}


function EntryRow({
  meal,
  last,
  isSaved,
  onPress,
  onBookmark,
}: {
  meal: Meal;
  last: boolean;
  isSaved: boolean;
  onPress: () => void;
  onBookmark: () => void;
}) {
  return (
    <View style={[s.entry, !last && s.entryLine]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Edit ${meal.name}`}
        accessibilityHint="Long press to save this food to your library"
        accessibilityActions={[
          { name: "save", label: isSaved ? `${meal.name} is saved` : `Save ${meal.name}` },
        ]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "save") onBookmark();
        }}
        onPress={() => {
          tap();
          onPress();
        }}
        onLongPress={() => {
          tap();
          onBookmark();
        }}
        style={s.entryMainPressable}
      >
        <View style={s.entryMain}>
          <Text style={s.entryName} numberOfLines={2}>
            {meal.name}
          </Text>
          <Text style={s.entrySubText} numberOfLines={1}>
            {meal.qty ?? "1 serving"} · {Math.round(meal.protein ?? 0)}g protein
          </Text>
        </View>
        <Text style={s.entryKcal}>{fmtInt(meal.calories ?? 0)} kcal</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { paddingHorizontal: 0, paddingBottom: 120 },
  mute: { color: N.mute, fontSize: 13 },
  hidden: { opacity: 0 },
  dayStrip: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 4,
  },
  dayNavBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  dayTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  dayTitle: { fontFamily: NSerif, fontWeight: "400", fontSize: 16, color: N.ink },
  daySubtitle: { fontSize: 14, color: N.mute },
  hero: { flexDirection: "row", alignItems: "center", gap: 20, marginBottom: 12 },
  ringNumber: {
    fontFamily: NSerif,
    fontWeight: "400",
    fontSize: 28,
    color: N.ink,
    fontVariant: ["tabular-nums"],
  },
  ringSub: { color: N.mute, fontSize: 12, marginTop: 2 },
  stats: { flex: 1, gap: 10 },
  stat: {},
  statLabel: {
    color: N.mute,
    fontSize: 13,
  },
  statValue: {
    color: N.ink,
    fontSize: 18,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  statNote: { color: N.mute, fontSize: 12, fontWeight: "400" },
  macros: { gap: 12, marginBottom: 12 },
  macro: {},
  macroHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  macroLabel: { color: N.ink, fontSize: 14 },
  macroValue: {
    color: N.mute,
    fontSize: 13,
    fontVariant: ["tabular-nums"],
  },
  microLink: { color: N.acc, fontSize: 13, alignSelf: "flex-end" },
  chips: { gap: 8, paddingVertical: 6, paddingRight: 0 },
  section: { marginTop: 18 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flex: 1,
  },
  sectionTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  sectionRightWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  saveMealHeaderBtn: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  saveMealText: {
    fontFamily: Q.font.sansSemiBold,
    fontSize: 13,
    fontWeight: "600",
    color: Q.accent.sage,
  },
  renameBtn: {
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: { fontFamily: Q.font.sansRegular, fontSize: 13, color: Q.color.mute },
  sectionSub: {
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    fontSize: 13,
    fontVariant: ["tabular-nums"] as unknown as ("tabular-nums")[],
  },
  empty: { color: Q.color.mute, fontSize: 14, paddingVertical: 6 },
  rows: { padding: 0, overflow: "hidden", backgroundColor: "transparent", borderWidth: 0, borderRadius: 0 },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  entryMainPressable: {
    flex: 1,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginRight: 0,
  },
  entryLine: { borderBottomWidth: 1, borderBottomColor: Q.color.line },
  entryMain: { flex: 1, flexShrink: 1, minWidth: 0, paddingRight: 12 },
  entryName: { fontFamily: Q.font.sansMedium, color: Q.color.ink, fontSize: 16, fontWeight: "500" },
  entrySubText: { fontFamily: Q.font.sansRegular, color: Q.color.mute, fontSize: 13, marginTop: 2 },
  entryKcal: {
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    fontSize: 14,
    fontVariant: ["tabular-nums"] as unknown as ("tabular-nums")[],
  },
  remove: { color: Q.color.mute, fontSize: 16, paddingHorizontal: 4 },
  feelBar: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
  },
  feelPrompt: {
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    fontSize: 13,
    marginBottom: 8,
  },
  feelLinks: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  feelLink: {
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  feelDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginBottom: 6,
    backgroundColor: "transparent",
  },
  feelDotActive: {
    backgroundColor: Q.accent.sage,
  },
  feelLinkText: {
    fontFamily: Q.font.sansSemiBold,
    color: Q.color.mute,
    fontSize: 13,
    fontWeight: "600",
  },
  feelLinkTextActive: {
    color: Q.color.ink,
  },
  saveMealItemsContainer: {
    marginTop: 4,
    gap: 8,
  },
  saveMealItemsHeader: {
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    fontSize: 12,
    fontWeight: "500",
  },
  saveMealItemsList: {
    backgroundColor: Q.color.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Q.color.line,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  saveMealItemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  saveMealItemBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Q.color.line,
  },
  saveMealItemName: {
    fontFamily: Q.font.sansRegular,
    color: Q.color.ink,
    fontSize: 14,
    fontWeight: "500",
    flex: 1,
    marginRight: 8,
  },
  saveMealItemMeta: {
    fontFamily: Q.font.sansRegular,
    color: Q.color.mute,
    fontSize: 12,
  },
  feelCollapsedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: accentOutline(Q.accent.sage),
  },
  feelCollapsedChipText: {
    fontFamily: Q.font.sansSemiBold,
    color: Q.accent.sage,
    fontSize: 12,
    fontWeight: "600",
  },
  dockWrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    backgroundColor: Q.color.bg,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  dockLinks: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 8,
    alignItems: "center",
    gap: 18,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  dockLinkText: {
    fontFamily: Q.font.sansSemiBold,
    fontSize: 14,
    fontWeight: "600",
    color: Q.accent.sage,
  },
  dockLinkTextActive: {
    color: Q.color.ink,
    textDecorationLine: "underline",
  },
  dockLinkSecondary: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  dock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: Q.color.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: accentOutline(Q.accent.sage),
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 6,
    minHeight: 56,
  },
  dockInput: {
    flex: 1,
    fontFamily: Q.font.sansRegular,
    color: Q.color.ink,
    fontSize: 15,
    minHeight: 44,
    maxHeight: 120,
    paddingVertical: 8,
  },
  send: {
    width: 40,
    height: 40,
    minWidth: 40,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: Q.color.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  sendOff: { opacity: 0.4 },
  goalBlockStrip: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
    marginTop: 8,
    marginBottom: 4,
  },
});
