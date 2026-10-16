import type { CompassRule } from "../types";
import { checkStalledLift } from "./stalled-lift";
import { checkProteinTrainingRest } from "./protein-training-rest";
import { checkRestBetweenSets } from "./rest-between-sets";
import { checkSessionLengthDrift } from "./session-length-drift";
import { checkConsistency } from "./consistency";
import { checkVolumeBalance } from "./volume-balance";
import { checkCalorieAdherence } from "./calorie-adherence";
import { checkSleepTraining } from "./sleep-training";
import { checkWeightWaistPace } from "./weight-waist-pace";
import { checkEraResult } from "./era-result";

export const ALL_COMPASS_RULES: readonly CompassRule[] = [
  checkStalledLift,
  checkProteinTrainingRest,
  checkRestBetweenSets,
  checkSessionLengthDrift,
  checkConsistency,
  checkVolumeBalance,
  checkCalorieAdherence,
  checkSleepTraining,
  checkWeightWaistPace,
  checkEraResult,
] as const;
