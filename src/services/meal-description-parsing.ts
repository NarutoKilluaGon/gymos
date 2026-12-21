/**
 * Pure text parsing for a typed meal description. Nothing here knows
 * about the Food DB, saved foods, or nutrition — it only turns a
 * sentence into segments and a segment into a (name, amount, unit, size)
 * guess.
 */

/**
 * Recognized multi-item combined dish names that contain conjunctions
 * ("and", "with", "&") which should NOT be split into separate items.
 */
const COMBINED_DISH_CONJUNCTIONS: { pattern: RegExp; replacement: string }[] = [
  { pattern: /\b(chole|chhole)\s+(?:and|with|&)\s+(bhatur(?:e|a|as)?)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(pav|pao)\s+(?:and|with|&)\s+(bhaji)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(puri|poori)\s+(?:and|with|&)\s+(bhaji)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(rajma)\s+(?:and|with|&)\s+(chawal)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(dal|daal)\s+(?:and|with|&)\s+(chawal)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(idli)\s+(?:and|with|&)\s+(sambar)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(vada|wada)\s+(?:and|with|&)\s+(sambar)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(makki(?:\s+di)?\s+roti)\s+(?:and|with|&)\s+(sarson(?:\s+da)?\s+saag)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(mac)\s+(?:and|&)\s+(cheese)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(bread)\s+(?:and|&)\s+(butter)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(peanut\s+butter)\s+(?:and|&)\s+(jelly|jam)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(fish)\s+(?:and|&)\s+(chips)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(cookies)\s+(?:and|&)\s+(cream)\b/gi, replacement: "$1 $2" },
  { pattern: /\b(dal\s+makhani|butter\s+chicken)\s+(?:and|with|&)\s+(naan|roti)\b/gi, replacement: "$1 $2" },
];

const NON_FOOD_MODIFIER_WITH =
  /\s+with\s+(?=(?:no|zero|less|little|light|extra|half)\s+)/gi;

/**
 * Strip explicit meal-slot prefixes/suffixes ("for breakfast", "dinner:")
 * so the food segment passed to Food DB / AI stays clean.
 */
function stripSlotPhrase(segment: string): string {
  return segment
    .replace(/^(?:breakfast|lunch|snacks?|dinner|supper)\s*[:\-–—]\s*/i, "")
    .replace(/\s+(?:for|as|at)\s+(?:breakfast|lunch|snacks?|dinner|supper)\s*$/i, "")
    .trim();
}

/**
 * Split a typed description into candidate food segments on punctuation
 * (never inside decimals like "1.5"), food-list conjunctions
 * ("and"/"with"/"plus" as whole words — "coriander" stays intact),
 * and newlines. Combined dish names and qualifier phrases ("with no sugar")
 * are kept together.
 */
export function splitDescriptionSegments(description: string): string[] {
  let text = description;
  for (const { pattern, replacement } of COMBINED_DISH_CONJUNCTIONS) {
    text = text.replace(pattern, replacement);
  }
  // Protect thousands separators inside numbers ("1,000 g rice", "10,000 steps").
  text = text.replace(/(\d),(?=\d{3}\b)/g, "$1__NUM_COMMA__");
  // Protect "coffee with no sugar" / "curd with less salt" from splitting on "with".
  text = text.replace(NON_FOOD_MODIFIER_WITH, " __WITH_MOD__ ");
  return text
    .split(/\r?\n+|[;,+&]+|\.\s+|\s+(?:and|with|plus)\s+/i)
    .map((part) =>
      stripSlotPhrase(
        part
          .replace(/__NUM_COMMA__/g, "")
          .replace(/__WITH_MOD__/g, "with")
          .trim(),
      ),
    )
    .filter((part) => part.length > 0);
}

export type ParsedQuantity = {
  name: string;
  amount?: number;
  unit?: string;
  size?: "small" | "medium" | "large";
  /** Extracted cooking/prep state hint ("raw" | "cooked") without polluting name. */
  state?: "raw" | "cooked";
  /** True when user typed a vague amount ("few", "some", "little", "splash"). */
  ambiguousQuantity?: boolean;
  /** True when user typed a range ("2-3 rotis", "100-150g paneer"). */
  isRange?: boolean;
  rangeMin?: number;
  rangeMax?: number;
  /** Explicit calorie annotation when present ("protein bar 200 kcal"). */
  explicitKcal?: number;
  /** True when the input had an invalid/zero/negative quantity. */
  invalidQuantity?: boolean;
};

const UNICODE_FRACTIONS: Record<string, number> = {
  "½": 0.5,
  "¼": 0.25,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 0.125,
};

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const CANONICAL_UNITS: readonly string[] = [
  "tablespoon", "tablespoons", "tbsp",
  "teaspoon", "teaspoons", "tsp",
  "gram", "grams", "gm", "gms", "g",
  "kilogram", "kilograms", "kilo", "kilos", "kg",
  "millilitre", "milliliters", "milliliter", "millilitres", "ml",
  "litre", "liters", "liter", "litres", "l",
  "cup", "cups",
  "bowl", "bowls",
  "katori", "katoris",
  "glass", "glasses",
  "piece", "pieces", "pc", "pcs",
  "slice", "slices",
  "clove", "cloves",
  "pinch", "pinches",
  "handful", "handfuls",
  "serving", "servings",
  "plate", "plates",
  "scoop", "scoops",
  "oz", "ounce", "ounces",
  "lb", "pound", "pounds",
];

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i;
    for (let j = 1; j <= b.length; j++) {
      const val =
        a[i - 1] === b[j - 1]
          ? row[j - 1]!
          : Math.min(row[j - 1]!, row[j]!, prev) + 1;
      row[j - 1] = prev;
      prev = val;
    }
    row[b.length] = prev;
  }
  return row[b.length]!;
}

const FUZZY_EXCLUDED_FOOD_WORDS = new Set([
  "plant",
  "grass",
  "boil",
  "boiled",
  "soup",
  "roll",
  "rolls",
  "plum",
  "pear",
  "pork",
  "clam",
  "cram",
  "slab",
  "flat",
  "salt",
  "malt",
]);

/** Match or fuzzy-correct candidate word against canonical units.
 *  Short units (<= 4 chars) require exact match to avoid turning food words
 *  like "plant", "grass", or "boil" into units. Longer units allow edit
 *  distance <= 1 (or <= 2 for >= 8 chars). */
export function matchOrFuzzyUnit(candidate: string): string | null {
  const norm = candidate.toLowerCase().trim();
  if (!norm) return null;

  // Exact match first
  for (const u of CANONICAL_UNITS) {
    if (norm === u) return norm;
  }

  if (FUZZY_EXCLUDED_FOOD_WORDS.has(norm)) return null;

  // Fuzzy match only for words length >= 5 to prevent false positives on short foods
  if (norm.length >= 5) {
    const maxDist = norm.length >= 8 ? 2 : 1;
    let bestMatch: string | null = null;
    let bestDist = maxDist + 1;
    for (const u of CANONICAL_UNITS) {
      if (u.length >= 5 && Math.abs(u.length - norm.length) <= maxDist) {
        const d = levenshtein(norm, u);
        if (d <= maxDist && d < bestDist) {
          bestDist = d;
          bestMatch = u;
        }
      }
    }
    if (bestMatch) return bestMatch;
  }

  return null;
}

const SIZES_REGEX_STR = "small|medium|large";

function parseFractionValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed in UNICODE_FRACTIONS) {
    return UNICODE_FRACTIONS[trimmed]!;
  }
  // Mixed unicode: "1½", "2 ½"
  const mixedUnicode = trimmed.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/);
  if (mixedUnicode) {
    const whole = Number(mixedUnicode[1]);
    const frac = UNICODE_FRACTIONS[mixedUnicode[2]!] ?? 0;
    return whole + frac;
  }
  // Slash fraction: "1/2", "3/4"
  const slashMatch = trimmed.match(/^(\d+)\/(\d+)$/);
  if (slashMatch) {
    const num = Number(slashMatch[1]);
    const den = Number(slashMatch[2]);
    return den > 0 ? num / den : null;
  }
  // Mixed slash fraction: "1 1/2", "1-1/2"
  const mixedSlash = trimmed.match(/^(\d+)[\s-]+(\d+)\/(\d+)$/);
  if (mixedSlash) {
    const whole = Number(mixedSlash[1]);
    const num = Number(mixedSlash[2]);
    const den = Number(mixedSlash[3]);
    return den > 0 ? whole + num / den : null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

const BRAND_NUMBER_DISHES = /\b(?:7\s*up|5[\s-]*star|50[\s-]*50|20[\s-]*20|99\s*dosa)\b/i;

const VAGUE_QUANTITY_WORDS = /^(?:a\s+)?(?:few|some|little|bit\s+of|splash\s+of|drizzle\s+of|dash\s+of|some\s+amount\s+of|several|lots?\s+of)\s+(.+)$/i;

function extractStateHint(raw: string): {
  text: string;
  state?: "raw" | "cooked";
} {
  let text = raw.trim();
  let state: "raw" | "cooked" | undefined;

  const paren = text.match(/\((raw|cooked|boiled|uncooked)\)/i);
  if (paren) {
    const word = paren[1]!.toLowerCase();
    state = word === "raw" || word === "uncooked" ? "raw" : "cooked";
    text = text.replace(paren[0], " ").replace(/\s+/g, " ").trim();
  }

  return { text, ...(state ? { state } : {}) };
}

function extractExplicitKcal(raw: string): {
  text: string;
  explicitKcal?: number;
} {
  const match = raw.match(
    /(?:\(\s*(\d+(?:\.\d+)?)\s*(?:k?cal(?:ories?)?)\s*\)|\s+(\d+(?:\.\d+)?)\s*(?:k?cal(?:ories?)?))\s*$/i,
  );
  if (!match) return { text: raw };
  const val = Number(match[1] ?? match[2]);
  if (!Number.isFinite(val) || val < 0) return { text: raw };
  return {
    text: raw.slice(0, match.index).replace(/\s+/g, " ").trim(),
    explicitKcal: val,
  };
}

/**
 * Split a leading quantity from a typed food name — "1.5 tbsp ghee",
 * "200g rice", "2 banana", "half tomato", "1/2 cup rajma", "salt to taste",
 * "dozen eggs", "2-3 rotis", "2 x 200ml milk", "200g rice (cooked)",
 * "protein bar 200 kcal", "few almonds".
 */
export function parseLeadingQuantity(text: string): ParsedQuantity {
  const initialTrim = text.trim();
  if (!initialTrim) {
    return { name: "" };
  }

  // Extract explicit calorie annotations & (raw)/(cooked) hints first so they
  // never masquerade as serving counts or pollute catalog lookups.
  const kcalExtracted = extractExplicitKcal(initialTrim);
  const stateExtracted = extractStateHint(kcalExtracted.text);
  const trimmed = stateExtracted.text;
  const meta: Partial<ParsedQuantity> = {
    ...(stateExtracted.state ? { state: stateExtracted.state } : {}),
    ...(kcalExtracted.explicitKcal !== undefined
      ? { explicitKcal: kcalExtracted.explicitKcal }
      : {}),
  };

  if (!trimmed) {
    return { name: initialTrim, ...meta };
  }

  return { ...parseCoreQuantity(trimmed), ...meta };
}

function parseCoreQuantity(trimmed: string): ParsedQuantity {
  const meta: Partial<ParsedQuantity> = {};

  // Protect branded numeric dish names ("7up", "5 star", "50-50 biscuits")
  if (BRAND_NUMBER_DISHES.test(trimmed)) {
    return { name: trimmed, ...meta };
  }

  // Reject explicit negative or zero leading quantities (e.g. "-2 eggs", "0 rotis")
  const invalidLead = trimmed.match(/^(-\s*\d+(?:\.\d+)?|0(?:\.0+)?)\s+(.+)$/);
  if (invalidLead) {
    return {
      name: cleanFoodName(invalidLead[2]!),
      invalidQuantity: true,
      ...meta,
    };
  }

  // Dozen / half a dozen / pair idioms
  const halfDozen = trimmed.match(/^(?:half\s+a\s+dozen|a\s+half\s+dozen)\s+(?:of\s+)?(.+)$/i);
  if (halfDozen) {
    return { ...parseRest(6, halfDozen[1]!), ...meta };
  }
  const dozen = trimmed.match(/^(?:(\d+(?:\.\d+)?)\s+)?(?:a\s+)?dozen\s+(?:of\s+)?(.+)$/i);
  if (dozen) {
    const count = dozen[1] ? Number(dozen[1]) * 12 : 12;
    return { ...parseRest(count, dozen[2]!), ...meta };
  }
  const pair = trimmed.match(/^(?:a\s+)?pair\s+of\s+(.+)$/i);
  if (pair) {
    return { ...parseRest(2, pair[1]!), ...meta };
  }

  // Vague/ambiguous quantities ("few almonds", "some rice", "splash of milk")
  const vague = trimmed.match(VAGUE_QUANTITY_WORDS);
  if (vague) {
    return {
      name: cleanFoodName(vague[1]!),
      ambiguousQuantity: true,
      ...meta,
    };
  }

  // Multiplier syntax: "2 x 200ml milk", "2x 150 g paneer", "2 bowls of 150g dal"
  const multUnit = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*(?:[x×*]|(?:bowls?|cups?|plates?|packs?|packets?|scoops?|katoris?)\s+(?:of\s+)?)\s*(\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(.+)$/i,
  );
  if (multUnit) {
    const factor = Number(multUnit[1]);
    const innerAmt = Number(multUnit[2]);
    const innerUnit = matchOrFuzzyUnit(multUnit[3]!);
    if (
      Number.isFinite(factor) &&
      factor > 0 &&
      Number.isFinite(innerAmt) &&
      innerAmt > 0 &&
      innerUnit
    ) {
      return {
        name: cleanFoodName(multUnit[4]!),
        amount: Math.round(factor * innerAmt * 100) / 100,
        unit: innerUnit,
        ...meta,
      };
    }
  }

  // Simple multiplier prefix: "2x roti", "3× egg"
  const simpleMult = trimmed.match(/^(\d+(?:\.\d+)?)\s*[x×]\s+(.+)$/i);
  if (simpleMult) {
    const count = Number(simpleMult[1]);
    if (Number.isFinite(count) && count > 0) {
      return { ...parseRest(count, simpleMult[2]!), ...meta };
    }
  }

  // Numeric range: "2-3 rotis", "100-150g paneer", "1 to 2 bowls dal"
  const rangeMatch = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?\s+(.+)$/i,
  );
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min) {
      const mid = Math.round(((min + max) / 2) * 100) / 100;
      const base = parseRest(mid, rangeMatch[4]!, rangeMatch[3]);
      return {
        ...base,
        isRange: true,
        rangeMin: min,
        rangeMax: max,
        ...meta,
      };
    }
  }

  // 1. "to taste" check (e.g. "salt to taste", "to taste salt")
  const toTasteEnd = trimmed.match(/^(.*?)\s+(?:to\s+taste)$/i);
  if (toTasteEnd) {
    return {
      name: toTasteEnd[1]!.trim(),
      amount: 0,
      unit: "to taste",
    };
  }
  const toTasteStart = trimmed.match(/^(?:to\s+taste)\s+(.*)$/i);
  if (toTasteStart) {
    return {
      name: toTasteStart[1]!.trim(),
      amount: 0,
      unit: "to taste",
    };
  }

  // 2. Idiomatic word phrases: "a couple of", "one and a half", "two and a half"
  const oneAndAHalfMatch = trimmed.match(
    /^(?:one\s+and\s+a\s+half|1\s+and\s+a\s+half)\s+(.+)$/i,
  );
  if (oneAndAHalfMatch) {
    return parseRest(1.5, oneAndAHalfMatch[1]!);
  }

  const twoAndAHalfMatch = trimmed.match(
    /^(?:two\s+and\s+a\s+half|2\s+and\s+a\s+half)\s+(.+)$/i,
  );
  if (twoAndAHalfMatch) {
    return parseRest(2.5, twoAndAHalfMatch[1]!);
  }

  const coupleMatch = trimmed.match(/^(?:a\s+)?couple(?:\s+of)?\s+(.+)$/i);
  if (coupleMatch) {
    return parseRest(2, coupleMatch[1]!);
  }

  const handfulMatch = trimmed.match(
    /^(?:a\s+)?handful(?:\s+of)?\s+(.+)$/i,
  );
  if (handfulMatch) {
    return parseRest(1, handfulMatch[1]!, "handful");
  }

  const pinchMatch = trimmed.match(/^(?:a\s+)?pinch(?:\s+of)?\s+(.+)$/i);
  if (pinchMatch) {
    return parseRest(1, pinchMatch[1]!, "pinch");
  }

  // 3. "half" / "quarter" phrases
  const halfMatch = trimmed.match(
    /^half(?:\s+(?:a|an|of\s+a|of\s+an|of))?\s+(.+)$/i,
  );
  if (halfMatch) {
    return parseRest(0.5, halfMatch[1]!);
  }

  const quarterMatch = trimmed.match(
    /^quarter(?:\s+(?:a|an|of\s+a|of\s+an|of))?\s+(.+)$/i,
  );
  if (quarterMatch) {
    return parseRest(0.25, quarterMatch[1]!);
  }

  // 4. Standalone size lead: "small tomato", "medium onion", "large apple"
  const standaloneSizeMatch = trimmed.match(
    new RegExp(`^(${SIZES_REGEX_STR})\\s+(.+)$`, "i"),
  );
  if (standaloneSizeMatch) {
    const size = standaloneSizeMatch[1]!.toLowerCase() as "small" | "medium" | "large";
    return {
      name: cleanFoodName(standaloneSizeMatch[2]!),
      amount: 1,
      size,
    };
  }

  // 5. Numeric / fraction leading: digits, fractions ("1/2", "1 1/2", "½", "1½", "1.5")
  const numOrFracRegex =
    /^(\d+(?:[\s-]+\d+\/\d+|\/\d+|\.\d+)?|\d*\s*[½¼¾⅓⅔⅛])(?:\s*([a-zA-Z]+))?\s+(.+)$/;
  const numMatch = trimmed.match(numOrFracRegex);

  if (numMatch) {
    const parsedVal = parseFractionValue(numMatch[1]!);
    if (parsedVal !== null && parsedVal > 0) {
      const possibleUnit = numMatch[2];
      const remainder = numMatch[3]!;
      return parseRest(parsedVal, remainder, possibleUnit);
    }
  }

  // 6. Word numbers: "three eggs", "two rotis", "a banana"
  const wordNumRegex = new RegExp(
    `^(a|an|one|two|three|four|five|six|seven|eight|nine|ten)(?:\\s+([a-zA-Z]+))?\\s+(.+)$`,
    "i",
  );
  const wordMatch = trimmed.match(wordNumRegex);
  if (wordMatch) {
    const val = NUMBER_WORDS[wordMatch[1]!.toLowerCase()] ?? 1;
    const possibleUnit = wordMatch[2];
    const remainder = wordMatch[3]!;
    return parseRest(val, remainder, possibleUnit);
  }

  // 7. Trailing quantities: "fried rice 1 bowl", "keema kalegi 200 gm", "frooti 200 ml", "rice 1 cup"
  const trailingRegex =
    /^(.*?)\s+(\d+(?:[\s-]+\d+\/\d+|\/\d+|\.\d+)?|\d*\s*[½¼¾⅓⅔⅛])\s*([a-zA-Z]+)?$/;
  const trailingMatch = trimmed.match(trailingRegex);
  if (trailingMatch) {
    const candidateName = trailingMatch[1]!.trim();
    const candidateVal = parseFractionValue(trailingMatch[2]!);
    const rawUnit = trailingMatch[3];
    if (candidateName && candidateVal !== null && candidateVal > 0) {
      const matchedUnit = rawUnit ? matchOrFuzzyUnit(rawUnit) : null;
      if (rawUnit && matchedUnit) {
        return {
          name: cleanFoodName(candidateName),
          amount: Math.round(candidateVal * 100) / 100,
          unit: matchedUnit,
        };
      } else if (!rawUnit) {
        return {
          name: cleanFoodName(candidateName),
          amount: Math.round(candidateVal * 100) / 100,
        };
      }
    }
  }

  // Fallback: no quantity found
  return { name: trimmed };
}

function cleanFoodName(raw: string): string {
  return raw.replace(/^(?:of\s+|a\s+|an\s+)/i, "").trim();
}

function parseRest(
  amount: number,
  remainderText: string,
  initialUnit?: string,
): ParsedQuantity {
  let rest = remainderText.trim();
  let unit: string | undefined;
  let size: "small" | "medium" | "large" | undefined;

  // Check initialUnit against size or valid unit whitelist
  if (initialUnit) {
    const lowerInitial = initialUnit.toLowerCase().trim();
    if (/^(small|medium|large)$/i.test(lowerInitial)) {
      size = lowerInitial as "small" | "medium" | "large";
    } else {
      const matched = matchOrFuzzyUnit(lowerInitial);
      if (matched) {
        unit = matched;
      } else {
        // Not a unit! Reattach to remainder: e.g. "1 vada pav" -> "vada pav"
        rest = `${initialUnit} ${rest}`.trim();
      }
    }
  }

  // Check if rest starts with a recognized unit if unit wasn't found yet
  if (!unit) {
    const firstWordMatch = rest.match(/^([a-zA-Z]+)\b(?:\s+of)?(?:\s+(.*))?$/);
    if (firstWordMatch) {
      const candidateWord = firstWordMatch[1]!;
      const afterCandidate = (firstWordMatch[2] ?? "").trim();

      if (/^(small|medium|large)$/i.test(candidateWord)) {
        size = candidateWord.toLowerCase() as "small" | "medium" | "large";
        rest = afterCandidate;
      } else {
        const matched = matchOrFuzzyUnit(candidateWord);
        if (matched) {
          unit = matched;
          rest = afterCandidate;
        }
      }
    }
  } else {
    rest = cleanFoodName(rest);
  }

  // Check for size modifier in rest if not already set: "medium onion", "small tomato"
  if (!size) {
    const sizeMatch = rest.match(new RegExp(`^(${SIZES_REGEX_STR})\\s+(.+)$`, "i"));
    if (sizeMatch) {
      size = sizeMatch[1]!.toLowerCase() as "small" | "medium" | "large";
      rest = sizeMatch[2]!.trim();
    }
  }

  // Check for trailing secondary quantity in rest (e.g. "1 frooti 200 ml")
  if (rest) {
    const subTrailing = rest.match(/^(.*?)\s+(\d+(?:\.\d+)?)\s*([a-zA-Z]+)$/);
    if (subTrailing) {
      const subName = subTrailing[1]!.trim();
      const subVal = Number(subTrailing[2]);
      const subUnit = matchOrFuzzyUnit(subTrailing[3]!);
      if (subName && Number.isFinite(subVal) && subUnit) {
        return {
          name: cleanFoodName(subName),
          amount: Math.round(subVal * 100) / 100,
          unit: subUnit,
          ...(size ? { size } : {}),
        };
      }
    }
  }

  return {
    name: cleanFoodName(rest),
    amount: Math.round(amount * 100) / 100,
    ...(unit ? { unit } : {}),
    ...(size ? { size } : {}),
  };
}
