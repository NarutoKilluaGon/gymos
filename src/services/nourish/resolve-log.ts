import {
  getDescriptionAiProvider,
  isProxyCold,
  markProxyActive,
  type DescriptionAiProvider,
} from "@/services/meal-description-ai-provider";
import {
  matchSavedFood,
  resolveSegmentLocally,
} from "@/services/meal-food-resolution";
import {
  parseLeadingQuantity,
  splitDescriptionSegments,
} from "@/services/meal-description-parsing";
import {
  checkCountables,
  reconcileEnergy,
} from "@/services/nourish/local-food";
import {
  resolvePortionScale,
  scaleAllNutrients,
} from "@/services/nourish/portion-math";
import {
  findFoodDefinition,
  calculateFoodMacros,
} from "@/data/foods";
import {
  isSameUnit,
  matchFoodEntry,
  normalizeFoodName,
  scalePortionMacros,
} from "@/services/food-db";
import { getStorage, setStorage } from "@/storage/storage";
import {
  extractFoodUnit,
  type SavedFood,
} from "@/storage/repositories/saved-foods";
import { pickMicronutrients, type EstimatedFood } from "@/types/gymos";
import type { DraftItem, DraftSource } from "@/types/nourish";

/** How much to trust each source. Catalog values are exact for a stated
 *  portion; the user's own saved numbers are what they confirmed before;
 *  AI and typical-value guesses are estimates. */
const CONFIDENCE: Record<DraftSource, number> = {
  recent: 0, // Reused entries supply their original confidence directly.
  saved: 0.9,
  catalog: 0.85,
  ai: 0.6,
  local: 0.6,
  manual: 0.95,
};

/** Restaurant portions and cooking fat are unknowable from a sentence, so
 *  nothing logged while eating out is presented as better than a guess. */
const EATING_OUT_CEILING = 0.5;

export const LOCAL_ESTIMATE_NOTICE =
  "Estimated from typical values, please check";

export type ResolveOutcome =
  | { status: "empty" }
  | {
      status: "ready";
      items: DraftItem[];
      /** Shown above the review list when something needs a second look. */
      notice?: string;
    }
  | {
      status: "manual";
      /** The text to pre-fill in the manual entry form. */
      name: string;
      reason: "unreadable" | "unavailable";
    };

export type SegmentStatus = "matched" | "estimated" | "needs-input";

export type ConversionPromptInfo = {
  savedFoodId: string;
  savedFoodName: string;
  basisKind: "per_100g" | "per_100ml";
  eatenAmount: number;
  eatenUnit: string;
};

export type SegmentResolution = {
  segment: string;
  status: SegmentStatus;
  item?: DraftItem;
  reason?: string;
  needsConversion?: ConversionPromptInfo;
};

function formatAmount(amount: number): string {
  return String(Math.round(amount * 100) / 100);
}

function fromEstimated(food: EstimatedFood): DraftItem {
  const source: DraftSource =
    food.nutritionSource === "food-db"
      ? "catalog"
      : food.nutritionSource === "manual"
        ? "saved"
        : "ai";

  const qty = food.unit
    ? `${formatAmount(food.estimatedAmount)} ${food.unit}`.trim()
    : `${formatAmount(food.estimatedAmount)} ${food.estimatedAmount === 1 ? "piece" : "pieces"}`;

  return {
    name: food.name,
    qty,
    calories: food.calories,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
    ...pickMicronutrients(food),
    confidence: food.confidence !== undefined ? food.confidence : CONFIDENCE[source],
    multiplier: 1,
    source,
    ...(food.entryId ? { entryId: food.entryId } : {}),
    ...(food.category ? { category: food.category } : {}),
    ...(food.assumption ? { assumption: food.assumption } : {}),
    ...(food.source ? { aiSource: food.source } : {}),
    ...(food.zeroCalorieOk !== undefined ? { zeroCalorieOk: food.zeroCalorieOk } : {}),
  };
}

/** A saved food as a reviewable item (its own portion and numbers). */
export function savedFoodToDraft(saved: SavedFood): DraftItem {
  const number = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? value : 0;

  return {
    name: saved.name,
    qty: saved.qty ?? "1 serving",
    calories: number(saved.calories),
    protein: number(saved.protein),
    carbs: number(saved.carbs),
    fat: number(saved.fat),
    ...pickMicronutrients(saved),
    confidence:
      typeof saved.confidence === "number" && Number.isFinite(saved.confidence)
        ? saved.confidence
        : CONFIDENCE.saved,
    multiplier: 1,
    source: "saved",
    ...(saved.provenance ? { provenance: saved.provenance } : {}),
    ...(saved.basis ? { basis: saved.basis } : {}),
    ...(saved.recipe
      ? { recipeId: saved.recipeGroupId ?? saved.id }
      : saved.recipeGroupId
        ? { recipeId: saved.recipeGroupId }
        : {}),
    ...(typeof saved.recipeVersion === "number"
      ? { recipeVersion: saved.recipeVersion }
      : {}),
    ...(saved.nutrientCoverage
      ? { nutrientCoverage: saved.nutrientCoverage }
      : {}),
  };
}

function finalize(items: DraftItem[], eatingOut: boolean): DraftItem[] {
  const sane = reconcileEnergy(checkCountables(items));

  return eatingOut
    ? sane.map((item) => ({
        ...item,
        confidence: Math.min(item.confidence, EATING_OUT_CEILING),
      }))
    : sane;
}

/** AI Estimate Cache keyed by normalized description segment. Stored in memory and AsyncStorage. */
const AI_ESTIMATE_CACHE_KEY = "@gymos/ai-estimate-cache";
let memoryAiCache: Map<string, DraftItem> | null = null;

/** Reset in-memory AI estimate cache (used by privacy clear & tests). */
export function clearAiCacheMemory(): void {
  memoryAiCache = null;
}

async function getAiCache(): Promise<Map<string, DraftItem>> {
  if (memoryAiCache) return memoryAiCache;
  memoryAiCache = new Map();
  try {
    const raw = await getStorage<Record<string, DraftItem>>(AI_ESTIMATE_CACHE_KEY);
    if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw)) {
        if (v && typeof v === "object" && "name" in v && "calories" in v) {
          memoryAiCache.set(k, v as DraftItem);
        }
      }
    }
  } catch {
    // Ignore cache load errors
  }
  return memoryAiCache;
}

async function setAiCache(key: string, item: DraftItem): Promise<void> {
  const cache = await getAiCache();
  cache.set(key, item);
  try {
    const obj: Record<string, DraftItem> = {};
    for (const [k, v] of cache.entries()) {
      obj[k] = v;
    }
    await setStorage(AI_ESTIMATE_CACHE_KEY, obj);
  } catch {
    // Ignore cache write errors
  }
}

/** Sanity / plausibility check on AI response */
export function isPlausibleItem(item: DraftItem): boolean {
  if (item.calories < 0 || item.calories > 3000) return false;
  if (item.protein < 0 || item.protein > 200) return false;
  if (item.carbs < 0 || item.carbs > 400) return false;
  if (item.fat < 0 || item.fat > 200) return false;
  return true;
}

/** Lenient validation of AI response: fills missing fields with 0 */
export function lenientDraftFromEstimate(food: EstimatedFood): DraftItem {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
  const draft = fromEstimated({
    ...food,
    calories: num(food.calories),
    protein: num(food.protein),
    carbs: num(food.carbs),
    fat: num(food.fat),
  });

  // Recompute calories if macros disagree wildly (reconcile) unless zero-calorie ok
  const calcCal = Math.round(4 * draft.protein + 4 * draft.carbs + 9 * draft.fat);
  if (draft.calories === 0 && calcCal > 0 && !food.zeroCalorieOk) {
    draft.calories = calcCal;
  }
  return draft;
}

/**
 * Request estimation for a single segment from the proxy.
 * Timeout is 45,000ms (45s) for the first request after idle to allow Render proxy cold start,
 * or 25,000ms (25s) for warm requests (matching proxy's 22s total budget).
 * The proxy handles internal upstream retry; client avoids duplicate requests.
 */
async function fetchAllWithRetry(
  segment: string,
  provider: DescriptionAiProvider,
  fresh?: boolean,
): Promise<EstimatedFood[]> {
  const timeoutMs = isProxyCold() ? 45_000 : 25_000;
  return new Promise<EstimatedFood[]>(async (resolve) => {
    const timer = setTimeout(() => {
      resolve([]);
    }, timeoutMs);

    try {
      const est = await provider.estimate(
        segment,
        fresh ? { fresh: true } : undefined,
      );
      clearTimeout(timer);
      const validFoods = est.foods.filter((f) => Boolean(f) && !f.unresolved);
      if (validFoods.length > 0) {
        markProxyActive();
        resolve(validFoods);
      } else {
        resolve([]);
      }
    } catch {
      clearTimeout(timer);
      resolve([]);
    }
  });
}

async function fetchWithRetry(
  segment: string,
  provider: DescriptionAiProvider,
  fresh?: boolean,
): Promise<EstimatedFood | null> {
  const all = await fetchAllWithRetry(segment, provider, fresh);
  return all[0] ?? null;
}

/**
 * R17: Resolve a segment preserving ALL valid food items returned by the AI
 * provider (never silently dropping item #2+ from a multi-food response).
 */
export async function resolveSegmentItems(
  segment: string,
  provider: DescriptionAiProvider,
  fresh?: boolean,
): Promise<DraftItem[]> {
  const foods = await fetchAllWithRetry(segment, provider, fresh);
  if (foods.length === 0) return [];

  const items: DraftItem[] = [];
  for (const est of foods) {
    const entry = matchFoodEntry(est.name, 3);
    let item: DraftItem;
    if (entry && isSameUnit(est.unit, entry.unit)) {
      const scaled = scalePortionMacros(entry, est.estimatedAmount);
      item = {
        name: entry.name,
        qty: `${formatAmount(est.estimatedAmount)} ${entry.unit}`.trim(),
        calories: scaled.calories,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
        confidence: 0.85,
        multiplier: 1,
        source: "catalog",
        entryId: entry.id,
        provenance: { category: "food_database", sourceId: entry.id },
      };
    } else {
      item = lenientDraftFromEstimate(est);
      item.provenance = {
        category: "ai_estimate",
        portionQuality: "user_estimate",
      };
    }
    if (isPlausibleItem(item)) {
      items.push(item);
    }
  }

  return items;
}

/**
 * Stage 1: Resolve all segments locally (≤ 50ms).
 * Strict resolution order:
 * 1. Exact saved food
 * 2. Exact catalog name or exact alias (whole phrase only)
 * 3. Cached AI estimate
 * 4. Queued for Stage 2 AI or unresolved manual row
 */
export async function resolveStage1(
  segments: readonly string[],
  saved: readonly SavedFood[],
): Promise<{
  resolutions: SegmentResolution[];
  unknownSegments: { segment: string; index: number }[];
}> {
  const cache = await getAiCache();
  const resolutions: SegmentResolution[] = [];
  const unknownSegments: { segment: string; index: number }[] = [];

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]!;
    const parsed = parseLeadingQuantity(segment);
    const baseName = parsed.name || segment;
    // R03: preserve extracted raw/cooked state in catalog/saved lookups so
    // "200 g rice (raw)" resolves as raw rice instead of cooked rice.
    const candidateName =
      parsed.state && !new RegExp(`\\b${parsed.state}\\b`, "i").test(baseName)
        ? `${baseName} ${parsed.state}`
        : baseName;

    // V02 / R03: Honor invalid (-2 eggs, 0 rotis) and ambiguous (few almonds) flags.
    // Never fall through to default amount = 1 AND NEVER send to AI (`unknownSegments`).
    if (parsed.invalidQuantity) {
      resolutions.push({
        segment,
        status: "needs-input",
        reason: `Invalid quantity in "${segment}". Enter a positive amount.`,
      });
      continue;
    }

    if (parsed.ambiguousQuantity) {
      resolutions.push({
        segment,
        status: "needs-input",
        reason: `Specify how much "${baseName}" you had.`,
      });
      continue;
    }

    const applyUserOverrides = (item: DraftItem): DraftItem => {
      let next = item;
      if (parsed.explicitKcal !== undefined) {
        next = {
          ...next,
          calories: parsed.explicitKcal,
          assumption: `Using your stated ${parsed.explicitKcal} kcal.`,
        };
      }
      if (parsed.isRange && parsed.rangeMin !== undefined && parsed.rangeMax !== undefined) {
        next = {
          ...next,
          assumption: `Range ${parsed.rangeMin}–${parsed.rangeMax} (midpoint used — please confirm).`,
        };
      }
      return next;
    };

    // 1. Exact saved food — use the single shared portion conversion engine
    //    so all known macros and micronutrients scale together and unknown
    //    household weights are never mistaken for serving counts.
    const savedFood = matchSavedFood(candidateName, [...saved]);
    if (savedFood) {
      const draft = savedFoodToDraft(savedFood);
      if (parsed.amount !== undefined && parsed.amount > 0) {
        const scale = resolvePortionScale({
          basis: savedFood.basis,
          savedQty: savedFood.qty,
          eatenAmount: parsed.amount,
          eatenUnit: parsed.unit,
        });
        if (!scale.ok) {
          // V02: Missing personal serving conversion MUST ask the user —
          // never let AI bypass the conversion guard.
          const needsConversion: ConversionPromptInfo | undefined =
            scale.reason === "needs_conversion" &&
            (savedFood.basis?.kind === "per_100g" ||
            savedFood.basis?.kind === "per_100ml")
              ? {
                  savedFoodId: savedFood.id,
                  savedFoodName: savedFood.name,
                  basisKind: savedFood.basis.kind,
                  eatenAmount: parsed.amount,
                  eatenUnit: parsed.unit ?? "serving",
                }
              : undefined;
          resolutions.push({
            segment,
            status: "needs-input",
            reason: scale.message,
            ...(needsConversion ? { needsConversion } : {}),
          });
          continue;
        }
        if (scale.factor !== 1) {
          const scaled = scaleAllNutrients(draft, scale.factor);
          Object.assign(draft, scaled);
        }
        draft.qty = scale.displayQty;
      }
      resolutions.push({
        segment,
        status: "matched",
        item: applyUserOverrides(draft),
      });
      continue;
    }

    // 2. Exact catalog match from food-db (minScore 3) or data/foods
    // Pass state-qualified segment when raw/cooked was extracted from parentheses
    // (try "raw rice" prefix form as well as "rice raw" suffix form).
    const statePrefixName =
      parsed.state && !new RegExp(`\\b${parsed.state}\\b`, "i").test(baseName)
        ? `${parsed.state} ${baseName}`
        : candidateName;
    const lookupSegment = parsed.state
      ? [
          parsed.amount !== undefined ? String(parsed.amount) : "",
          parsed.unit ?? "",
          statePrefixName,
        ]
          .filter(Boolean)
          .join(" ")
      : segment;
    const local = resolveSegmentLocally(lookupSegment, [...saved]);
    if (!local.unresolved) {
      resolutions.push({
        segment,
        status: "matched",
        item: applyUserOverrides(fromEstimated(local)),
      });
      continue;
    }

    const def = findFoodDefinition(candidateName);
    if (def) {
      const amount = parsed.amount !== undefined ? parsed.amount : 1;
      const effectiveUnit = parsed.unit || (def.katoriG ? "katori" : undefined);
      const macros = calculateFoodMacros(def, amount, effectiveUnit, parsed.size);
      const unitLabel = parsed.unit
        ? parsed.unit
        : def.katoriG
          ? "katori"
          : def.pieceG
            ? amount === 1
              ? "piece"
              : "pieces"
            : "serving";
      const formattedQty = `${formatAmount(amount)} ${unitLabel}`.trim();

      resolutions.push({
        segment,
        status: "matched",
        item: applyUserOverrides({
          name: def.name,
          qty: formattedQty,
          calories: macros.calories,
          protein: macros.protein,
          carbs: macros.carbs,
          fat: macros.fat,
          confidence: 0.85,
          multiplier: 1,
          source: "catalog",
        }),
      });
      continue;
    }

    // 3. AI Estimate Cache — R02: scale cached base to the requested quantity!
    // Never return a cached 1-bowl total when the user asked for 2 bowls.
    const norm = segment.toLowerCase().trim();
    const normName = normalizeFoodName(candidateName);
    const normUnit = extractFoodUnit(parsed.unit || segment);
    const batchKey = `${normName}|${normUnit}`;
    const exactCached = cache.get(norm);
    if (exactCached) {
      resolutions.push({
        segment,
        status: "estimated",
        item: applyUserOverrides({ ...exactCached }),
      });
      continue;
    }
    const baseCached =
      (batchKey ? cache.get(batchKey) : undefined) ??
      (parsed.name ? cache.get(parsed.name.toLowerCase().trim()) : undefined);
    if (baseCached && parsed.amount !== undefined && parsed.amount > 0) {
      const scale = resolvePortionScale({
        basis: baseCached.basis,
        savedQty: baseCached.qty,
        eatenAmount: parsed.amount,
        eatenUnit: parsed.unit,
      });
      if (scale.ok) {
        const scaled = scaleAllNutrients(baseCached, scale.factor);
        resolutions.push({
          segment,
          status: "estimated",
          item: applyUserOverrides({
            ...scaled,
            qty: scale.displayQty,
            multiplier: 1,
          }),
        });
        continue;
      }
    }

    // 4. Unknown segment: placeholder for Stage 2 AI or manual entry
    const cleanName = candidateName;
    const fallbackUnit = parsed.unit
      ? parsed.unit
      : (parsed.amount && parsed.amount > 1 ? "pieces" : "piece");
    const fallbackQty = parsed.amount
      ? `${formatAmount(parsed.amount)} ${fallbackUnit}`
      : "1 serving";

    resolutions.push({
      segment,
      status: "needs-input",
      reason: cleanName ? `Don't know '${cleanName}' yet` : "No amount given",
      item: {
        name: cleanName,
        qty: fallbackQty,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        confidence: 0,
        multiplier: 1,
        source: "manual",
      },
    });
    unknownSegments.push({ segment, index: i });
  }

  return { resolutions, unknownSegments };
}

/**
 * Return per-segment resolution results for Kitchen and detailed reviews.
 * Runs Stage 1 local match instantly, then proxy enrichment for unknown items.
 */
/**
 * Resolve a single segment with proxy AI and Food DB precedence check.
 */
export async function resolveSingleSegment(
  segment: string,
  provider: DescriptionAiProvider,
  fresh?: boolean,
): Promise<DraftItem | null> {
  const est = await fetchWithRetry(segment, provider, fresh);
  if (!est || est.unresolved) return null;

  const entry = matchFoodEntry(est.name, 3);
  let item: DraftItem;
  if (entry && isSameUnit(est.unit, entry.unit)) {
    const scaled = scalePortionMacros(entry, est.estimatedAmount);
    item = fromEstimated({
      ...est,
      entryId: entry.id,
      calories: scaled.calories,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fat: scaled.fat,
      ...pickMicronutrients(scaled),
      nutritionSource: "food-db",
    });
  } else {
    item = lenientDraftFromEstimate(est);
  }

  const isWater =
    item.name.toLowerCase().includes("water") ||
    item.name.toLowerCase().includes("paani");
  const isZeroAllowed =
    est.zeroCalorieOk === true ||
    item.zeroCalorieOk === true ||
    isWater;
  const hasCalories = item.calories > 0 || isZeroAllowed;

  if (isPlausibleItem(item) && hasCalories) {
    await setAiCache(segment.toLowerCase().trim(), item);
    const normKey = `${normalizeFoodName(item.name)}|${extractFoodUnit(item.qty)}`;
    await setAiCache(normKey, item);
    return item;
  }
  return null;
}

/**
 * Return per-segment resolution results for Kitchen and detailed reviews.
 * Runs Stage 1 local match instantly, then proxy enrichment for unknown items.
 */
export async function resolveSegments(
  text: string,
  options?: {
    saved?: readonly SavedFood[];
    eatingOut?: boolean;
    provider?: DescriptionAiProvider | null;
    onUpdate?: (resolutions: SegmentResolution[]) => void;
    fresh?: boolean;
  },
): Promise<SegmentResolution[]> {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const saved = options?.saved ?? [];
  const rawSegments = splitDescriptionSegments(trimmed);
  const provider =
    options?.provider === undefined
      ? getDescriptionAiProvider()
      : options.provider;

  const { resolutions, unknownSegments } = await resolveStage1(rawSegments, saved);

  // If no proxy or no unknown items, we're done
  if (!provider || unknownSegments.length === 0) {
    return resolutions;
  }

  // Notify initial state if callback provided
  options?.onUpdate?.([...resolutions]);

  // Stage 2: Parallel proxy requests (max 3 concurrent, deduped by normalized segment)
  const CONCURRENCY = 3;

  // Deduplicate identical segments across unknown items
  const uniqueSegmentsMap = new Map<string, { segment: string; indices: number[] }>();
  for (const { segment, index } of unknownSegments) {
    const key = segment.toLowerCase().trim();
    const existing = uniqueSegmentsMap.get(key);
    if (existing) {
      existing.indices.push(index);
    } else {
      uniqueSegmentsMap.set(key, { segment, indices: [index] });
    }
  }

  const uniqueQueue = Array.from(uniqueSegmentsMap.values());
  const expandedByIndex = new Map<number, SegmentResolution[]>();
  const buildExpanded = (): SegmentResolution[] => {
    const out: SegmentResolution[] = [];
    for (let idx = 0; idx < resolutions.length; idx++) {
      const replacement = expandedByIndex.get(idx);
      if (replacement) {
        out.push(...replacement);
      } else {
        out.push(resolutions[idx]!);
      }
    }
    return out;
  };

  for (let i = 0; i < uniqueQueue.length; i += CONCURRENCY) {
    const chunk = uniqueQueue.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async ({ segment, indices }) => {
        // Use the shared multi-item resolver so Kitchen recipe/meal builders
        // and service callers preserve every food returned by AI in order.
        const items = await resolveSegmentItems(segment, provider, options?.fresh);
        if (items.length > 0) {
          for (const index of indices) {
            const origSegment = resolutions[index]?.segment || segment;
            expandedByIndex.set(
              index,
              items.map((item) => ({
                segment: origSegment,
                status: "estimated" as const,
                item: { ...item },
              })),
            );
          }
        } else {
          for (const index of indices) {
            expandedByIndex.set(index, [
              {
                segment: resolutions[index]?.segment || segment,
                status: "needs-input",
                reason: "Couldn't estimate.",
              },
            ]);
          }
        }
        options?.onUpdate?.(buildExpanded());
      }),
    );
  }

  return buildExpanded();
}

/**
 * Staged resolution pipeline:
 * Instant local answer (≤ 50ms) -> parallel proxy calls -> human review items.
 * Never dumps text to a blank form.
 */
export async function resolveStaged(
  text: string,
  options: {
    saved: readonly SavedFood[];
    eatingOut?: boolean;
    provider?: DescriptionAiProvider | null;
  },
  onUpdate?: (items: DraftItem[]) => void,
): Promise<ResolveOutcome> {
  const trimmed = text.trim();
  if (!trimmed) return { status: "empty" };

  const eatingOut = options.eatingOut === true;
  const resolutions = await resolveSegments(text, {
    saved: options.saved,
    eatingOut,
    provider: options.provider,
    onUpdate: (segs) => {
      const liveItems = segs.map((s) => s.item!).filter(Boolean);
      onUpdate?.(finalize(liveItems, eatingOut));
    },
  });

  const finalItems = resolutions.map((s) => s.item!).filter(Boolean);
  if (finalItems.length === 0) {
    return { status: "empty" };
  }

  return {
    status: "ready",
    items: finalize(finalItems, eatingOut),
  };
}

/**
 * Turn a typed sentence ("2 rotis, dal, paneer bhurji") into reviewable items.
 * Backward compatible wrapper over staged resolution: if any item remains
 * unresolved (0 kcal manual source), returns manual fallback for legacy callers/tests,
 * while resolveStaged keeps items as cards for the modern review UI.
 */
export async function resolveLogText(
  text: string,
  options: {
    saved: readonly SavedFood[];
    eatingOut?: boolean;
    /** Undefined = use the configured proxy; null = force offline. */
    provider?: DescriptionAiProvider | null;
  },
): Promise<ResolveOutcome> {
  const trimmed = text.trim();
  if (!trimmed) return { status: "empty" };

  const eatingOut = options.eatingOut === true;
  const resolutions = await resolveSegments(text, {
    saved: options.saved,
    eatingOut,
    provider: options.provider,
  });

  // If any segment couldn't be resolved (source is manual or status is needs-input with 0 kcal),
  // return legacy manual status so whole-entry manual fallback behaves as expected in older tests/callers.
  const hasUnresolved = resolutions.some(
    (r) =>
      r.status === "needs-input" ||
      !r.item ||
      (r.item && r.item.source === "manual" && r.item.calories === 0),
  );

  if (hasUnresolved) {
    const provider =
      options.provider === undefined
        ? getDescriptionAiProvider()
        : options.provider;
    return {
      status: "manual",
      name: trimmed,
      reason: provider ? "unreadable" : "unavailable",
    };
  }

  const finalItems = resolutions.map((s) => s.item!).filter(Boolean);
  if (finalItems.length === 0) {
    return { status: "empty" };
  }

  return {
    status: "ready",
    items: finalize(finalItems, eatingOut),
  };
}

