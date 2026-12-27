import type { CompassRule } from "../types";

/**
 * Paused: counting only low-volume workouts cannot show whether short sleep
 * is associated with lower volume. Re-enable only with comparable workouts,
 * complete sleep windows and all eligible workouts in each group denominator.
 * Keep the entry point silent for callers outside the active rule registry.
 */
export const checkSleepTraining: CompassRule = () => null;
