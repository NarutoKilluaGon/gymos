import { CARDIO_ACTIVITIES, matchCardioActivity } from "@/data/cardio";
import type { CardioActivity } from "@/types/gymos";

export const MET: Readonly<Record<string, number>> = Object.fromEntries(
  CARDIO_ACTIVITIES.map((a) => [a.id, a.met]),
);

/** Estimated calories per minute when logged without calories. */
export const WORKOUT_CARDIO_KCAL_PER_MIN = 8;

export type CardioEstimate = {
  activity: CardioActivity;
  name: string;
  detail: string;
  minutes: number;
  distanceKm?: number;
  steps?: number;
  kcal: number;
  isEstimate: boolean;
  needsActivity?: boolean;
};

const METRES_PER_FLOOR = 3;
const CLIMB_EFFICIENCY = 0.25;
const DESCENT_FACTOR = 1.3;
const JOULES_PER_KCAL = 4184;
const GRAVITY = 9.8;
const KM_PER_MILE = 1.609;
const STEPS_PER_KM = 1300;

// Build comprehensive regex for detecting cardio
const ALL_ALIASES = CARDIO_ACTIVITIES.filter((a) => a.id !== "custom").flatMap((a) => a.aliases);
const EXTRA_CARDIO_TERMS = [
  "cardio",
  "workout",
  "exercise",
  "floor",
  "floors",
  "flight",
  "flights",
  "storey",
  "storeys",
  "stair",
  "stairs",
  "climb",
  "climbed",
  "climbing",
  "step",
  "steps",
];

const ALIAS_PATTERN_STR = ALL_ALIASES.concat(EXTRA_CARDIO_TERMS)
  .map((a) => a.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&"))
  .join("|");

export const CARDIO_PATTERN = new RegExp(
  `\\b(${ALIAS_PATTERN_STR})\\b|\\d+\\s*(?:km|kms|kilometers?|kilometres?|mi|miles?|steps?)\\b`,
  "i",
);

const NEGATED_CARDIO_PATTERN =
  /\b(?:didn'?t|did\s+not|no|never|skipped?|skip|without|forgot\s+to)\s+(?:\w+\s+){0,2}(?:walk|walked|walking|run|ran|running|jog|jogged|jogging|cycle|cycled|cycling|swim|swam|swimming|cardio|workout|exercise|stairs?|steps?)\b/i;

const FOOD_AROUND_WORKOUT_PATTERN =
  /\b(?:after|before|post|pre)[-\s]+(?:my\s+|the\s+|a\s+)?(?:workout|gym|run|walk|jog|cardio|training|session|swim|cycling|exercise)\b/i;

const FOOD_QUANTITY_CUE_PATTERN =
  /\b\d+(?:\.\d+)?\s*(?:g|gm|gms|grams?|kg|ml|l|cups?|bowls?|katoris?|tbsp|tsp|slices?|eggs?|rotis?|bananas?|scoops?|plates?|pieces?|pcs?)\b|\b(?:protein\s+shake|shake|oats|banana|chicken|paneer|rice|roti|dal|eggs?|milk|curd|coffee|tea|chai|smoothie|sandwich|salad|meal)\b/i;

const NON_CARDIO_FALSE_POSITIVES =
  /\b(?:runny\s+eggs?|walking\s+tacos?|swim\s*wear|jogger\s+pants?|running\s+shoes?|cycling\s+(?:club|meeting)|walk-?in)\b/i;

export function looksLikeCardio(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;

  // Never route non-cardio phrases containing cardio stems ("runny eggs", "walking tacos")
  if (NON_CARDIO_FALSE_POSITIVES.test(clean)) return false;

  // Never route explicit negations ("didn't walk", "no cardio today") to cardio logging.
  if (NEGATED_CARDIO_PATTERN.test(clean)) return false;

  // If the text is clearly a meal timed around exercise ("1 cup oats after workout",
  // "protein shake post run"), keep it in the food logger.
  if (
    FOOD_AROUND_WORKOUT_PATTERN.test(clean) &&
    FOOD_QUANTITY_CUE_PATTERN.test(clean)
  ) {
    return false;
  }

  // Standalone singular "floor"/"step" without climbing context or plural shouldn't hijack food ("1 floor cake").
  if (
    /\b(?:floor|step)\b/i.test(clean) &&
    !/\b(?:climb|climbed|climbing|walk|walked|walking|run|ran|running)\b/i.test(clean)
  ) {
    const withoutAmbiguous = clean.replace(/\b(?:floor|step)\b/gi, " ");
    return CARDIO_PATTERN.test(withoutAmbiguous);
  }

  return (
    CARDIO_PATTERN.test(clean) ||
    /\b\d+(?:\.\d+)?k\s*(?:run|walk|jog|race|marathon)\b/i.test(clean) ||
    /\b\d+\s*m\s+(?:swim|run|row|sprint)\b/i.test(clean) ||
    /\b\d+:\d{2}\s+(?:run|walk|jog|cycle|swim|cardio)\b/i.test(clean)
  );
}

/**
 * Standard ACSM metabolic equations for walking and running on an incline.
 * Returns grade-adjusted MET.
 */
function acsmMet(
  isRun: boolean,
  speedKmH: number,
  inclinePercent: number,
): number {
  const speedMMin = (speedKmH * 1000) / 60;
  const grade = inclinePercent / 100;

  if (isRun) {
    // Running formula: VO2 = 3.5 + (0.2 * S) + (0.9 * S * G)
    const vo2 = 3.5 + 0.2 * speedMMin + 0.9 * speedMMin * grade;
    return vo2 / 3.5;
  }

  // Walking formula: VO2 = 3.5 + (0.1 * S) + (1.8 * S * G)
  const vo2 = 3.5 + 0.1 * speedMMin + 1.8 * speedMMin * grade;
  return vo2 / 3.5;
}

/**
 * Deterministic calorie estimate for a typed cardio description.
 * Parses activity, duration, distance, incline and speed.
 * Never silently defaults unknown activities to Walk.
 */
export function estimateCardio(
  text: string,
  weightKg: number,
): CardioEstimate | null {
  const clean = text.trim();
  if (!clean) return null;
  // Normalize thousands separators ("10,000 steps" -> "10000 steps")
  const lower = clean.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1");

  // R05 / C21: Negated phrases NEVER produce a completed cardio estimate, even on direct calls.
  if (NEGATED_CARDIO_PATTERN.test(lower)) return null;

  // 1. FLOORS / STAIRS
  const floors = lower.match(
    /(\d+(?:\.\d+)?)\s*(?:floors?|flights?|storeys?|stories)\b(?:\s*[x×*]\s*(\d+)|,?\s*(\d+)\s*(?:times|reps))?/,
  );

  if (floors) {
    const count = Number(floors[1]);
    const reps = Number(floors[2] ?? floors[3] ?? 1);
    const metres = Math.round(count * reps * METRES_PER_FLOOR);
    const kcal = Math.round(
      ((metres * weightKg * GRAVITY) / CLIMB_EFFICIENCY / JOULES_PER_KCAL) *
        DESCENT_FACTOR,
    );

    return {
      activity: "stairmaster",
      name: "Stair climb",
      detail:
        reps > 1
          ? `${count} floors × ${reps}, about ${metres} m climbed`
          : `${count} floors, about ${metres} m climbed`,
      minutes: 0,
      kcal,
      isEstimate: true,
    };
  }

  // 2. PARSE ACTIVITY
  const matchedDef = matchCardioActivity(lower);

  // Reject explicit negative durations or distances (e.g. "-20 min walk")
  if (/(?:^|\s)-\s*\d+(?:\.\d+)?\s*(?:sec|secs|seconds?|min|mins|minutes?|hr|hrs|hours?|h|km|kms|mi|miles?|m|steps?)\b/i.test(lower)) {
    return null;
  }

  // R05 / C11: Parse pace ("at 6 min/km", "6:00/km", "8 min/mi") BEFORE duration
  // so "6 min/km" is NEVER mistaken for a 6-minute run!
  const paceMatch = lower.match(
    /\b(?:at\s+)?(\d+(?:\.\d+)?)(?::([0-5]\d))?\s*(?:min(?:ute)?s?)?\s*\/\s*(km|mi|mile)\b/i,
  );
  const paceMinPerUnit = paceMatch
    ? Number(paceMatch[1]) + (paceMatch[2] ? Number(paceMatch[2]) / 60 : 0)
    : undefined;
  const paceUnit = paceMatch ? paceMatch[3]!.toLowerCase() : undefined;
  const lowerWithoutPace = paceMatch ? lower.replace(paceMatch[0], " ") : lower;

  // R05 / C24: Parse explicit user-reported calories ("burned 200 kcal").
  const userKcalMatch = lowerWithoutPace.match(
    /\b(?:burned|burn|burnt)?\s*(\d+(?:\.\d+)?)\s*(?:k?cal(?:ories?)?)\b/i,
  );
  const userReportedKcal = userKcalMatch ? Math.round(Number(userKcalMatch[1])) : undefined;

  // 3. PARSE DURATION (sum hours, minutes [singular or plural], seconds, or colon H:MM)
  // m alone is NOT minutes (it may be meters in "1000m swim" or "swim 1000m")
  const colonMatch = lowerWithoutPace.match(/\b(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\b/);
  const hoursMatch = lowerWithoutPace.match(/\b(\d+(?:\.\d+)?)\s*(?:hr|hrs|hours?|h)\b/i);
  const minsMatch = lowerWithoutPace.match(
    /\b(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?)\b/i,
  );
  const secsMatch = lowerWithoutPace.match(
    /\b(\d+(?:\.\d+)?)\s*(?:sec|secs|seconds?)\b/i,
  );

  let minutes = 0;
  if (hoursMatch || minsMatch || secsMatch) {
    const hoursMinutes = hoursMatch ? Number(hoursMatch[1]) * 60 : 0;
    const rawMinutes = minsMatch ? Number(minsMatch[1]) : 0;
    const secMinutes = secsMatch ? Number(secsMatch[1]) / 60 : 0;
    minutes = Math.round((hoursMinutes + rawMinutes + secMinutes) * 100) / 100;
  } else if (colonMatch) {
    const a = Number(colonMatch[1]);
    const b = Number(colonMatch[2]);
    const c = colonMatch[3] !== undefined ? Number(colonMatch[3]) : undefined;
    minutes =
      c !== undefined
        ? Math.round((a * 60 + b + c / 60) * 100) / 100
        : a * 60 + b;
  }

  // Guard against absurd durations (over 24 hours in one cardio log)
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) {
    return null;
  }

  // 4. PARSE DISTANCE & STEPS
  // Avoid matching incomplete "mi" while typing "min"
  let distanceKm: number | undefined;
  const isTypingMi = /(?:^|\s)\d+(?:\.\d+)?\s*mi$/i.test(lowerWithoutPace);
  if (!isTypingMi) {
    const distMatch = lowerWithoutPace.match(
      /\b(\d+(?:\.\d+)?)\s*(km|kms|kilometers?|kilometres?|mi|miles?)\b(?!\w)/i,
    );
    const metersBefore = !distMatch
      ? lowerWithoutPace.match(/\b(\d+(?:\.\d+)?)\s*m\b(?=\s+(?:swim|swam|run|ran|row|rowed|sprint|lap|laps)\b)/i)
      : null;
    const metersAfter = !distMatch && !metersBefore
      ? lowerWithoutPace.match(/\b(?:swim|swam|run|ran|row|rowed|sprint|lap|laps)\s+(\d+(?:\.\d+)?)\s*m\b/i)
      : null;
    const shorthandKMatch = !distMatch && !metersBefore && !metersAfter
      ? lowerWithoutPace.match(/\b(\d+(?:\.\d+)?)k\s*(?:run|jog|walk|race)\b/i)
      : null;
    if (distMatch) {
      const val = Number(distMatch[1]);
      const unit = distMatch[2].toLowerCase();
      distanceKm = unit.startsWith("mi") ? val * KM_PER_MILE : val;
      distanceKm = Math.round(distanceKm * 100) / 100;
    } else if (metersBefore || metersAfter) {
      const meters = Number((metersBefore ?? metersAfter)![1]);
      distanceKm = Math.round((meters / 1000) * 100) / 100;
    } else if (shorthandKMatch) {
      distanceKm = Math.round(Number(shorthandKMatch[1]) * 100) / 100;
    }
  }

  // Derive duration from distance × pace when pace was specified (e.g. "5 km at 6 min/km" -> 30 min).
  if (minutes <= 0 && distanceKm && distanceKm > 0 && paceMinPerUnit && paceMinPerUnit > 0) {
    const distInPaceUnit =
      paceUnit && paceUnit.startsWith("mi") ? distanceKm / KM_PER_MILE : distanceKm;
    minutes = Math.round(distInPaceUnit * paceMinPerUnit * 100) / 100;
  }

  // Guard against absurd single-entry distances (> 300 km)
  if (distanceKm !== undefined && (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 300)) {
    return null;
  }

  // R05 / C28: Reject implausible run speed (> 35 km/h, e.g. "run 5 km in 2 min")
  if (
    distanceKm &&
    distanceKm > 0 &&
    minutes > 0 &&
    (matchedDef?.id === "running" || matchedDef?.id === "jogging") &&
    distanceKm / (minutes / 60) > 35
  ) {
    return null;
  }

  // Parse steps (e.g. "8000 steps", "10k steps", "5000 step")
  let steps: number | undefined;
  const stepsMatch = lower.match(
    /\b(\d+(?:\.\d+)?)\s*(k)?\s*steps?\b/i,
  );
  if (stepsMatch) {
    const rawVal = Number(stepsMatch[1]);
    const isK = Boolean(stepsMatch[2]);
    steps = Math.round(isK ? rawVal * 1000 : rawVal);
    if (!distanceKm) {
      distanceKm = Math.round((steps / STEPS_PER_KM) * 100) / 100;
    }
  }

  // 5. PARSE INCLINE & SPEED (preserve negative downhill incline sign!)
  const inclineMatch =
    lowerWithoutPace.match(/(?:^|\s)(?:on\s+)?(-?\d+(?:\.\d+)?)\s*(?:%|percent)?\s*(?:incline|grade|gradient)\b/i) ||
    lowerWithoutPace.match(/\b(?:incline|grade|gradient)\s*(?:of\s+)?(-?\d+(?:\.\d+)?)\s*(?:%|percent)?/i);
  const inclinePercent = inclineMatch ? Number(inclineMatch[1]) : 0;

  const speedMatch =
    lower.match(/\b(?:at\s+)?(\d+(?:\.\d+)?)\s*(?:km\/h|kmh|kph|mph)\s*(?:speed)?\b/i) ||
    lower.match(/\bspeed\s*(?:of\s+)?(\d+(?:\.\d+)?)\s*(?:km\/h|kmh|kph|mph)?\b/i);
  const rawSpeed = speedMatch ? Number(speedMatch[1]) : undefined;
  const isMph = speedMatch && speedMatch[0].includes("mph");
  const speedKmH = rawSpeed ? (isMph ? rawSpeed * KM_PER_MILE : rawSpeed) : undefined;

  // If no time or distance was specified, cannot estimate
  if (minutes <= 0 && (!distanceKm || distanceKm <= 0)) {
    return null;
  }

  // Activity definition
  const isRun = matchedDef?.id === "running" || matchedDef?.id === "jogging";
  const isWalk = matchedDef?.id === "walking" || matchedDef?.id === "treadmill" || (!matchedDef && Boolean(steps));

  // Calculate MET with potential incline/speed grade adjustment
  let effectiveMet = matchedDef?.met ?? (steps ? 3.5 : 4.5);

  if ((isWalk || isRun) && (inclinePercent > 0 || speedKmH !== undefined)) {
    const defaultSpeed = isRun ? 9 : 5;
    const finalSpeed = speedKmH ?? defaultSpeed;
    effectiveMet = acsmMet(isRun, finalSpeed, Math.max(0, inclinePercent));
  }

  // Calorie calculation — preserve explicit user-reported calories if given!
  let kcal = 0;
  let isEstimate = true;
  if (userReportedKcal !== undefined) {
    kcal = userReportedKcal;
    isEstimate = false;
  } else if (minutes > 0) {
    kcal = Math.round((effectiveMet * weightKg * minutes) / 60);
  } else if (distanceKm) {
    const factor = matchedDef?.distanceFactor ?? (isRun ? 1.0 : isWalk ? 0.55 : 0.4);
    kcal = Math.round(weightKg * distanceKm * factor);
  }

  // Detail text
  let detail = "";
  if (steps) {
    detail = `${steps.toLocaleString()} steps`;
    if (distanceKm) {
      detail += ` (${Math.round(distanceKm * 10) / 10} km)`;
    }
  } else if (minutes > 0) {
    // Show seconds when duration is under 2 minutes with fractional minutes (e.g. "90 sec", not "2 min").
    if (minutes < 2 && !Number.isInteger(minutes)) {
      detail = `${Math.round(minutes * 60)} sec`;
    } else {
      detail = `${Math.round(minutes)} min`;
    }
    if (inclinePercent !== 0) {
      detail += `, ${inclinePercent}% incline`;
    }
    if (speedKmH !== undefined) {
      detail += ` @ ${Math.round(speedKmH * 10) / 10} km/h`;
    }
  } else if (distanceKm) {
    detail = `${Math.round(distanceKm * 10) / 10} km`;
  }

  // Activity name and missing activity check
  const activityName = matchedDef ? matchedDef.label : (steps ? "Walking" : "Cardio");
  const activityId = matchedDef ? matchedDef.id : (steps ? "walking" : "other");
  const needsActivity = !matchedDef && !steps;

  return {
    activity: activityId,
    name: activityName,
    detail,
    minutes: Math.round(minutes * 10) / 10,
    distanceKm,
    steps,
    kcal,
    isEstimate,
    needsActivity,
  };
}
