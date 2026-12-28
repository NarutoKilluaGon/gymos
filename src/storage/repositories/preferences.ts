import AsyncStorage from "@react-native-async-storage/async-storage";
import { recordEvent } from "@/storage/events";

const WEIGHT_UNIT_KEY = "@gymos/weight-unit";

export type WeightUnit = "kg" | "lb";

export async function getWeightUnit(): Promise<WeightUnit> {
  try {
    const value = await AsyncStorage.getItem(WEIGHT_UNIT_KEY);
    if (value === "lb") return "lb";
    return "kg";
  } catch {
    return "kg";
  }
}

export async function setWeightUnit(unit: WeightUnit): Promise<void> {
  await AsyncStorage.setItem(WEIGHT_UNIT_KEY, unit);
}

const KG_TO_LB = 2.20462;

export function convertWeight(value: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return value;
  return from === "kg" ? value * KG_TO_LB : value / KG_TO_LB;
}

const CM_PER_INCH = 2.54;

/** Convert between the two length units the app stores (in ↔ cm). */
export function convertLength(
  value: number,
  from: LengthUnit,
  to: LengthUnit,
): number {
  if (from === to) return value;

  return from === "in" ? value * CM_PER_INCH : value / CM_PER_INCH;
}

const SLEEP_TARGET_KEY = "@gymos/sleep-target-hours";
const STEP_TARGET_KEY = "@gymos/step-target";
const WATER_TARGET_KEY = "@gymos/water-target-ml";

export async function getWaterTargetMl(): Promise<number> {
  try {
    const value = await AsyncStorage.getItem(WATER_TARGET_KEY);
    if (value !== null) {
      const parsed = parseInt(value, 10);
      if (!isNaN(parsed) && parsed >= 500) return parsed;
    }
    return 2500;
  } catch {
    return 2500;
  }
}

export async function setWaterTargetMl(ml: number): Promise<void> {
  const previous = await getWaterTargetMl();
  const clamped = Math.max(500, Math.min(10000, Math.round(ml)));
  await AsyncStorage.setItem(WATER_TARGET_KEY, String(clamped));
  if (previous !== clamped) {
    await recordEvent("target.changed", {
      module: "habits",
      key: "waterMl",
      from: previous,
      to: clamped,
    });
  }
}

export async function getSleepTargetHours(): Promise<number> {
  try {
    const value = await AsyncStorage.getItem(SLEEP_TARGET_KEY);
    if (value !== null) {
      const parsed = parseFloat(value);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return 8;
  } catch {
    return 8;
  }
}

export async function setSleepTargetHours(hours: number): Promise<void> {
  const previous = await getSleepTargetHours();
  const clamped = Math.max(1, Math.min(24, hours));
  await AsyncStorage.setItem(SLEEP_TARGET_KEY, String(clamped));
  if (previous !== clamped) {
    await recordEvent("target.changed", {
      module: "habits",
      key: "sleepHours",
      from: previous,
      to: clamped,
    });
  }
}

export async function getStepTarget(): Promise<number> {
  try {
    const value = await AsyncStorage.getItem(STEP_TARGET_KEY);
    if (value !== null) {
      const parsed = parseInt(value, 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return 8000;
  } catch {
    return 8000;
  }
}

export async function setStepTarget(target: number): Promise<void> {
  const previous = await getStepTarget();
  const clamped = Math.max(1000, Math.min(100000, Math.round(target)));
  await AsyncStorage.setItem(STEP_TARGET_KEY, String(clamped));
  if (previous !== clamped) {
    await recordEvent("target.changed", {
      module: "move",
      key: "steps",
      from: previous,
      to: clamped,
    });
  }
}

const LENGTH_UNIT_KEY = "@gymos/length-unit";
export type LengthUnit = "in" | "cm";

export async function getLengthUnit(): Promise<LengthUnit> {
  try {
    const value = await AsyncStorage.getItem(LENGTH_UNIT_KEY);
    if (value === "cm") return "cm";
    return "in";
  } catch {
    return "in";
  }
}

export async function setLengthUnit(unit: LengthUnit): Promise<void> {
  await AsyncStorage.setItem(LENGTH_UNIT_KEY, unit);
}

const LAST_PART_KEY = "@gymos/last-measurement-part";
const LAST_SIDE_KEY = "@gymos/last-measurement-side";

export async function getLastMeasurementPart(): Promise<string> {
  try {
    const val = await AsyncStorage.getItem(LAST_PART_KEY);
    if (val && ["biceps", "waist", "chest", "thigh"].includes(val)) {
      return val;
    }
    return "biceps";
  } catch {
    return "biceps";
  }
}

export async function setLastMeasurementPart(part: string): Promise<void> {
  await AsyncStorage.setItem(LAST_PART_KEY, part);
}

export async function getLastMeasurementSide(): Promise<"left" | "right"> {
  try {
    const val = await AsyncStorage.getItem(LAST_SIDE_KEY);
    if (val === "left" || val === "right") return val;
    return "right";
  } catch {
    return "right";
  }
}

export async function setLastMeasurementSide(side: "left" | "right"): Promise<void> {
  await AsyncStorage.setItem(LAST_SIDE_KEY, side);
}
