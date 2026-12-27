import type { CompassRule } from "../types";
import { checkStalledLift } from "./stalled-lift";
import { checkProteinTrainingRest } from "./protein-training-rest";
import { checkRestBetweenSets } from "./rest-between-sets";
import { checkSessionLengthDrift } from "./session-length-drift";
import { checkConsistency } from "./consistency";
import { checkVolumeBalance } from "./volume-balance";
import { checkCalorieAdherence } from "./calorie-adherence";
import { checkWeightWaistPace } from "./weight-waist-pace";
import { checkEraResult } from "./era-result";
import { checkSleepTraining } from "./sleep-training";
import { checkAdaptiveTdee } from "./adaptive-tdee";
import { checkPhasePacing } from "./phase-pacing";
import { checkPriorityMuscleAudit } from "./priority-muscle-audit";
import { checkPlanChurnScore } from "./plan-churn-score";
import { checkSleepStrengthDelta } from "./sleep-strength-delta";
import { checkHydrationPerformance } from "./hydration-performance";
import { checkMealSatietyPattern } from "./meal-satiety-pattern";
import { checkWeekendMacroDrift } from "./weekend-macro-drift";
import { checkCardioInterference } from "./cardio-interference";
import { checkIntegrityAndBlindspots } from "./integrity-and-blindspots";

export const ALL_COMPASS_RULES: readonly CompassRule[] = [
  checkStalledLift,
  checkProteinTrainingRest,
  checkRestBetweenSets,
  checkSessionLengthDrift,
  checkConsistency,
  checkVolumeBalance,
  checkCalorieAdherence,
  checkWeightWaistPace,
  checkEraResult,
  checkSleepTraining,
  checkAdaptiveTdee,
  checkPhasePacing,
  checkPriorityMuscleAudit,
  checkPlanChurnScore,
  checkSleepStrengthDelta,
  checkHydrationPerformance,
  checkMealSatietyPattern,
  checkWeekendMacroDrift,
  checkCardioInterference,
  checkIntegrityAndBlindspots,
] as const;
