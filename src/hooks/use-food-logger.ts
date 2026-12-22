import { createId } from "@/utils/id";
import { useCallback, useRef, useState } from "react";

import {
  getDescriptionAiProvider,
  isProxyCold,
} from "@/services/meal-description-ai-provider";
import { parseLeadingQuantity } from "@/services/meal-description-parsing";
import { classifyMixedInput } from "@/services/nourish/intent-classifier";
import {
  resolveStage1,
  resolveSegmentItems,
  savedFoodToDraft,
  type ConversionPromptInfo,
} from "@/services/nourish/resolve-log";
import {
  resolvePortionScale,
  scaleAllNutrients,
  withNamedPortion,
} from "@/services/nourish/portion-math";
import { pickSlot, slotFromText } from "@/services/nourish/slots";
import {
  updateSavedFood,
  type SavedFood,
} from "@/storage/repositories/saved-foods";
import type { MealSlot } from "@/types/gymos";
import type { DraftItem } from "@/types/nourish";
import { getTodayKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

export type StagedSegment = {
  id: string;
  segment: string;
  status: "matched" | "estimating" | "estimated" | "failed";
  item?: DraftItem;
  error?: string;
  needsConversion?: ConversionPromptInfo;
};

export type ReviewState = {
  items: DraftItem[];
  stagedSegments?: StagedSegment[];
  estimating?: boolean;
  estimatingProgress?: { current: number; total: number };
  isColdStart?: boolean;
  notice?: string;
  slot: MealSlot;
  /** "HH:MM" eaten, or "" for no clock time. */
  at: string;
  /** The day this entry was opened for. Snapshotted so confirming after
   *  midnight does not move it onto the new day. */
  dayKey: string;
};

export type ManualState = {
  name: string;
  slot?: MealSlot;
  /** Day and "HH:MM" ("" for none) snapshotted when the sheet opened. */
  dayKey: string;
  at: string;
};

/** The date/time context captured when an entry is started. */
type DayContext = { dayKey: string; at: string };

export function clock(now: Date): string {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** Valid "HH:MM", else null. */
export function parseClock(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);

  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  return hours < 24 && minutes < 60
    ? `${String(hours).padStart(2, "0")}:${match[2]}`
    : null;
}

/**
 * State machine behind "log anything": type a sentence → resolve it →
 * review → save. Used by the Today dock and the global quick-add sheet so
 * both behave identically.
 */
export function useFoodLogger(input: {
  dayKey: string;
  /** Resolves the day to log to from the live clock at the moment an entry
   *  is started (not from render state). Defaults to `dayKey`. */
  resolveDay?: () => string;
  saved: readonly SavedFood[];
  /** Sections that already have entries on the viewed day. */
  filled: ReadonlySet<MealSlot>;
  save: (args: {
    items: readonly DraftItem[];
    slot: MealSlot;
    at: string | null;
    dayKey: string;
  }) => Promise<boolean>;
  /** Called when the text describes exercise instead of food. */
  onCardioText?: (text: string) => void;
  onLogged?: () => void;
}) {
  const { dayKey, resolveDay, saved, filled, save, onCardioText, onLogged } =
    input;
  const [busy, setBusy] = useState(false);
  const [busyMessage] = useState<string | null>(null);
  const [eatingOut, setEatingOut] = useState(false);
  const [review, setReviewState] = useState<ReviewState | null>(null);
  const [manual, setManual] = useState<ManualState | null>(null);

  // Refs keep request cancellation, retry lookups, and duplicate-submit guards
  // synchronous and free of React state-updater side effects.
  const requestIdRef = useRef(0);
  const reviewRef = useRef<ReviewState | null>(null);
  const rememberedFoods = useRef(new Map<string, { original: SavedFood; updated: SavedFood }>());
  const savingRef = useRef(false);

  const setReview = useCallback(
    (
      next:
        | ReviewState
        | null
        | ((prev: ReviewState | null) => ReviewState | null),
    ) => {
      setReviewState((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        // Closing or replacing the review cancels any in-flight estimation.
        if (value === null && prev !== null) {
          requestIdRef.current += 1;
        }
        reviewRef.current = value;
        return value;
      });
    },
    [],
  );

  /** The day to log to and, for today only, the current clock time. */
  const snapshot = useCallback((): DayContext => {
    const day = resolveDay ? resolveDay() : dayKey;

    return { dayKey: day, at: day === getTodayKey() ? clock(new Date()) : "" };
  }, [dayKey, resolveDay]);

  const openReview = useCallback(
    (
      items: DraftItem[],
      options?: {
        notice?: string;
        named?: MealSlot | null;
        context?: DayContext;
      },
    ) => {
      const { dayKey: day, at } = options?.context ?? snapshot();

      setReview({
        items: items.map((item) => ({ ...item, draftId: createId() })),
        ...(options?.notice ? { notice: options.notice } : {}),
        at,
        dayKey: day,
        slot: pickSlot({
          named: options?.named ?? null,
          at: at || null,
          filled,
        }),
      });
    },
    [filled, setReview, snapshot],
  );

  /** Returns true when the text was handled (so the caller can clear it). */
  const submit = useCallback(
    async (text: string): Promise<boolean> => {
      const trimmed = text.trim();

      if (!trimmed || busy) return false;

      const classification = classifyMixedInput(trimmed);
      if (classification.kind === "empty") return false;

      if (classification.kind === "cardio" && onCardioText) {
        onCardioText(classification.cardioSegments.join(", "));
        return true;
      }

      // Mixed food + cardio: surface the cardio part to the cardio handler AND
      // keep all food segments flowing into the food review (never drop either).
      if (classification.kind === "mixed" && onCardioText) {
        onCardioText(classification.cardioSegments.join(", "));
      }

      const rawSegments = classification.foodSegments;
      if (rawSegments.length === 0) return false;

      const context = snapshot();
      const slot = pickSlot({
        named: slotFromText(trimmed),
        at: context.at || null,
        filled,
      });

      const provider = getDescriptionAiProvider();
      const cold = isProxyCold();
      const requestId = ++requestIdRef.current;

      // Step 1: Instant local resolution (≤ 50ms)
      const { resolutions, unknownSegments } = await resolveStage1(rawSegments, saved.map((food) => {
        const remembered = rememberedFoods.current.get(food.id);
        return remembered?.original === food ? remembered.updated : food;
      }));
      // Bail if a newer request started while Stage 1 was running.
      if (requestIdRef.current !== requestId) return false;

      const unknownIndices = new Set(unknownSegments.map((u) => u.index));
      const staged: StagedSegment[] = resolutions.map((res, i) => {
        // Both matched local/saved foods AND cached AI estimates are resolved rows.
        if ((res.status === "matched" || res.status === "estimated") && res.item) {
          return {
            id: `seg-${requestId}-${i}`,
            segment: res.segment,
            status: res.status === "estimated" ? ("estimated" as const) : ("matched" as const),
            item: res.item,
          };
        }
        // V02: Invalid/ambiguous quantities or missing serving conversions are NOT
        // sent to AI — keep them in Review with their exact clarification reason.
        if (res.status === "needs-input" && !unknownIndices.has(i)) {
          return {
            id: `seg-${requestId}-${i}`,
            segment: res.segment,
            status: "failed" as const,
            error: res.reason ?? "Needs your input.",
            ...(res.needsConversion ? { needsConversion: res.needsConversion } : {}),
          };
        }
        if (!provider) {
          return {
            id: `seg-${requestId}-${i}`,
            segment: res.segment,
            status: "failed" as const,
            error: "Offline — enter manually or retry when available.",
          };
        }
        return {
          id: `seg-${requestId}-${i}`,
          segment: res.segment,
          status: "estimating" as const,
        };
      });

      if (!provider || unknownSegments.length === 0) {
        const matchedItems = staged.map((s) => s.item).filter(Boolean) as DraftItem[];
        const hasLocalClarification = staged.some(
          (s) =>
            s.status === "failed" &&
            !s.error?.startsWith("Offline —"),
        );
        if (matchedItems.length === 0 && !hasLocalClarification) {
          showToast("Offline and not a food I know. Add it manually.");
          setManual({ name: trimmed, ...context });
          return true;
        }
        setReview({
          items: matchedItems,
          stagedSegments: staged,
          estimating: false,
          slot,
          at: context.at,
          dayKey: context.dayKey,
        });
        return true;
      }

      // Step 2: Open "Check before saving" sheet IMMEDIATELY with live progress!
      setReview({
        items: staged.map((s) => s.item).filter(Boolean) as DraftItem[],
        stagedSegments: staged,
        estimating: true,
        estimatingProgress: { current: 1, total: unknownSegments.length },
        isColdStart: cold,
        slot,
        at: context.at,
        dayKey: context.dayKey,
      });

      // Background Stage 2: Parallel proxy requests keyed by request ID + stable row IDs.
      (async () => {
        let completedCount = 0;
        const CONCURRENCY = 3;

        const uniqueMap = new Map<string, { segment: string; ids: string[] }>();
        for (const { segment, index } of unknownSegments) {
          const rowId = staged[index]?.id;
          if (!rowId) continue;
          const key = segment.toLowerCase().trim();
          const existing = uniqueMap.get(key);
          if (existing) {
            existing.ids.push(rowId);
          } else {
            uniqueMap.set(key, { segment, ids: [rowId] });
          }
        }

        const queue = Array.from(uniqueMap.values());

        for (let i = 0; i < queue.length; i += CONCURRENCY) {
          if (requestIdRef.current !== requestId) return;
          const chunk = queue.slice(i, i + CONCURRENCY);
          await Promise.all(
            chunk.map(async ({ segment, ids }) => {
              // V03: Preserve ALL valid food items returned by the AI provider
              // instead of silently dropping item #2+.
              const items = await resolveSegmentItems(segment, provider);
              // Drop late results if this review was cancelled or replaced.
              if (requestIdRef.current !== requestId) return;
              completedCount += ids.length;
              const idSet = new Set(ids);

              setReview((prev) => {
                if (!prev || !prev.stagedSegments) return prev;
                if (requestIdRef.current !== requestId) return prev;
                const nextStaged: StagedSegment[] = [];
                for (const row of prev.stagedSegments) {
                  if (!idSet.has(row.id)) {
                    nextStaged.push(row);
                    continue;
                  }
                  if (items.length === 0) {
                    nextStaged.push({
                      ...row,
                      status: "failed" as const,
                      error: "Couldn't estimate.",
                      item: undefined,
                    });
                  } else if (items.length === 1) {
                    nextStaged.push({
                      ...row,
                      status: "estimated" as const,
                      item: { ...items[0]! },
                      error: undefined,
                    });
                  } else {
                    items.forEach((it, idx) => {
                      nextStaged.push({
                        id: `${row.id}-${idx}`,
                        segment: it.name || row.segment,
                        status: "estimated" as const,
                        item: { ...it },
                        error: undefined,
                      });
                    });
                  }
                }
                const stillEstimating = nextStaged.some((s) => s.status === "estimating");
                const currentItems = nextStaged.map((s) => s.item).filter(Boolean) as DraftItem[];
                return {
                  ...prev,
                  items: currentItems,
                  stagedSegments: nextStaged,
                  estimating: stillEstimating,
                  estimatingProgress: {
                    current: Math.min(completedCount + 1, unknownSegments.length),
                    total: unknownSegments.length,
                  },
                  isColdStart: false,
                };
              });
            }),
          );
        }
      })();

      return true;
    },
    [busy, filled, onCardioText, saved, setReview, snapshot],
  );

  const retrySegment = useCallback(
    async (segmentId: string) => {
      const provider = getDescriptionAiProvider();
      if (!provider) return;

      // Read the retry target from the current ref BEFORE updating state.
      const currentReview = reviewRef.current;
      const targetSeg = currentReview?.stagedSegments?.find((s) => s.id === segmentId);
      if (!targetSeg) return;

      // V02: Never retry invalid or ambiguous quantities through AI.
      const parsedRetry = parseLeadingQuantity(targetSeg.segment);
      if (parsedRetry.invalidQuantity || parsedRetry.ambiguousQuantity) {
        return;
      }

      const requestId = requestIdRef.current;

      setReview((prev) => {
        if (!prev || !prev.stagedSegments) return prev;
        const next = prev.stagedSegments.map((s) =>
          s.id === segmentId
            ? { ...s, status: "estimating" as const, error: undefined }
            : s,
        );
        return {
          ...prev,
          stagedSegments: next,
          estimating: true,
        };
      });

      // V03: Preserve ALL returned foods on retry as well.
      const items = await resolveSegmentItems(targetSeg.segment, provider, true);
      if (requestIdRef.current !== requestId) return;

      setReview((prev) => {
        if (!prev || !prev.stagedSegments) return prev;
        const next: StagedSegment[] = [];
        for (const s of prev.stagedSegments) {
          if (s.id !== segmentId) {
            next.push(s);
            continue;
          }
          if (items.length === 0) {
            next.push({
              ...s,
              status: "failed" as const,
              error: "Couldn't estimate.",
              item: undefined,
            });
          } else if (items.length === 1) {
            next.push({
              ...s,
              status: "estimated" as const,
              item: { ...items[0]! },
              error: undefined,
            });
          } else {
            items.forEach((it, idx) => {
              next.push({
                id: `${s.id}-${idx}`,
                segment: it.name || s.segment,
                status: "estimated" as const,
                item: { ...it },
                error: undefined,
              });
            });
          }
        }
        const stillEstimating = next.some((s) => s.status === "estimating");
        const nextItems = next.map((s) => s.item).filter(Boolean) as DraftItem[];
        return {
          ...prev,
          items: nextItems,
          stagedSegments: next,
          estimating: stillEstimating,
        };
      });
    },
    [setReview],
  );

  const updateStagedItem = useCallback(
    (segmentId: string, updated: DraftItem) => {
      setReview((prev) => {
        if (!prev || !prev.stagedSegments) return prev;
        const nextStaged = prev.stagedSegments.map((s) =>
          s.id === segmentId ? { ...s, item: updated } : s,
        );
        const nextItems = nextStaged.map((s) => s.item).filter(Boolean) as DraftItem[];
        return { ...prev, stagedSegments: nextStaged, items: nextItems };
      });
    },
    [setReview],
  );

  const removeStagedSegment = useCallback(
    (segmentId: string) => {
      setReview((prev) => {
        if (!prev || !prev.stagedSegments) return prev;
        const nextStaged = prev.stagedSegments.filter((s) => s.id !== segmentId);
        const nextItems = nextStaged.map((s) => s.item).filter(Boolean) as DraftItem[];
        return { ...prev, stagedSegments: nextStaged, items: nextItems };
      });
    },
    [setReview],
  );

  const applySegmentConversion = useCallback(
    async (
      id: string,
      measurePerServing: number,
      saveAsServing: boolean,
    ): Promise<boolean> => {
      if (!Number.isFinite(measurePerServing) || measurePerServing <= 0) {
        return false;
      }
      const current = reviewRef.current;
      const target = current?.stagedSegments?.find((s) => s.id === id);
      const conv = target?.needsConversion;
      if (!current || !target || !conv) return false;

      const original = saved.find((f) => f.id === conv.savedFoodId);
      if (!original) return false;
      const remembered = rememberedFoods.current.get(original.id);
      const savedFood = remembered?.original === original ? remembered.updated : original;

      const nextBasis = withNamedPortion(
        savedFood.basis ?? { kind: conv.basisKind },
        conv.eatenUnit,
        measurePerServing,
      );

      const draft = savedFoodToDraft({ ...savedFood, basis: nextBasis });
      const scale = resolvePortionScale({
        basis: nextBasis,
        savedQty: savedFood.qty,
        eatenAmount: conv.eatenAmount,
        eatenUnit: conv.eatenUnit,
      });
      if (!scale.ok) return false;

      if (scale.factor !== 1) {
        Object.assign(draft, scaleAllNutrients(draft, scale.factor));
      }
      draft.qty = scale.displayQty;

      if (saveAsServing) {
        try {
          const updated = await updateSavedFood(savedFood.id, { basis: nextBasis });
          if (!updated) return false;
          rememberedFoods.current.set(savedFood.id, { original, updated: { ...savedFood, ...updated } });
        } catch {
          showToast("Couldn't save this portion size. Please try again.");
          return false;
        }
      }

      setReview((prev) => {
        if (!prev?.stagedSegments) return prev;
        const nextStaged = prev.stagedSegments.map((seg) =>
          seg.id === id
            ? {
                id: seg.id,
                segment: seg.segment,
                status: "matched" as const,
                item: draft,
              }
            : seg,
        );
        const nextItems = nextStaged
          .map((seg) => seg.item)
          .filter(Boolean) as DraftItem[];
        return { ...prev, stagedSegments: nextStaged, items: nextItems };
      });

      return true;
    },
    [saved, setReview],
  );

  const openManual = useCallback(
    (nameOrSlot: string = "", optionalSlot?: MealSlot) => {
      let name = nameOrSlot;
      let slot: MealSlot | undefined = optionalSlot;
      if (!optionalSlot && (["Breakfast", "Lunch", "Snacks", "Dinner"] as const).includes(nameOrSlot as MealSlot)) {
        slot = nameOrSlot as MealSlot;
        name = "";
      }
      setManual({ name, slot, ...snapshot() });
    },
    [snapshot],
  );

  const confirm = useCallback(async () => {
    if (!review || busy || savingRef.current || review.estimating) return;

    const items = review.items.filter((item) => item.multiplier > 0);

    if (items.length === 0) {
      setReview(null);

      return;
    }

    savingRef.current = true;
    setBusy(true);

    try {
      const ok = await save({
        items,
        slot: review.slot,
        at: parseClock(review.at),
        dayKey: review.dayKey,
      });

      if (ok) {
        setReview(null);
        onLogged?.();
      }
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  }, [busy, onLogged, review, save, setReview]);

  const saveManual = useCallback(
    async (item: DraftItem, slot: MealSlot, at?: string) => {
      if (savingRef.current) return;
      // The sheet's own snapshot; falls back to now only if it was closed.
      const context = manual ?? snapshot();
      const resolvedAt = at !== undefined ? parseClock(at) : parseClock(context.at);

      savingRef.current = true;
      setBusy(true);

      try {
        const ok = await save({
          items: [item],
          slot,
          at: resolvedAt,
          dayKey: context.dayKey,
        });

        if (ok) {
          setManual(null);
          onLogged?.();
        }
      } finally {
        savingRef.current = false;
        setBusy(false);
      }
    },
    [manual, onLogged, save, snapshot],
  );

  return {
    busy,
    busyMessage,
    eatingOut,
    setEatingOut,
    review,
    setReview,
    manual,
    setManual,
    submit,
    confirm,
    saveManual,
    openReview,
    openManual,
    retrySegment,
    applySegmentConversion,
    updateStagedItem,
    removeStagedSegment,
  };
}

export type FoodLogger = ReturnType<typeof useFoodLogger>;
