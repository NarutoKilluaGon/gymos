# GymOS v2 — Phase 2 Verification Notes (Data Hygiene)

Date: 2026-12-28
Branch: `release/v2`

## Changes Completed
- Added additive optional fields `confirmedUnusual` on `WorkoutSet`, and `ignoreInAnalytics`, `keepInAnalytics`, `outlierConfirmed` on `WorkoutSession` (`src/types/gymos.ts`).
- Added append-only events `workout.ignored` and `workout.kept` (`src/types/events.ts`).
- Created shared hygiene module `src/services/forge/hygiene.ts`:
  - `isValidSession()` / `validSessions()` (finished, not ignored, >= 3 working sets & >= 5 min duration, or explicitly kept).
  - `detectOutlierWeeks()` (flags weeks > 5x median of prior 8 valid weeks, needs >= 4 prior weeks).
  - `checkSetSanity()` / `isFlaggedSet()` (soft `"Is that right?"` warning when reps > 100 or weight > 500 kg / 1100 lb).
  - `buildDataTrustLine()` (`"Based on X of Y days logged"`).
  - `safeComparisonLine()` (omits comparison if either window is empty).
- Added `setSessionAnalyticsFlag(id, "ignore" | "keep" | "clear")` in `src/storage/repositories/workout-sessions.ts`.
- Wired soft `"Is that right?"` sanity warning into `src/components/workouts/set-row.tsx` (never blocks entry).
- Excluded ignored sessions and flagged sets from `src/components/workouts/records-view.tsx` and ignored sessions from `src/services/compass/stats.ts`.
- Added unit tests in `__tests__/v2-data-hygiene.test.ts`.
