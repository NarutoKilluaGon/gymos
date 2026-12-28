# GymOS v2 — Phase 1 Verification Notes (Streak Removal)

Date: 2026-12-28
Branch: `release/v2`

## Changes Completed
- Deleted `src/services/streak.ts` and `src/components/dashboard/streak-card.tsx`.
- Removed `getStreak` and `streak` state from `src/app/index.tsx`; week strip derives completed days strictly from finished `WorkoutSession`s.
- Removed `streakDays` / `todayActive` from `src/app/_layout.tsx` and `src/services/nudges.ts`.
- Added `cancelLegacyStreakNotifications()` in `src/services/notifications.ts` to cancel legacy `gymos-reminder-streak` and `nudge-streak-grace` notifications on apply/schedule.
- Removed `activeStreakDays` from `src/services/forge/calendar.ts`.
- Renamed `countsForStreak` -> `countsForProgress` in `src/storage/repositories/account.ts` and `src/components/workouts/forge-today.tsx` and removed streak wording from policy reason text.
- Rewrote `src/services/compass/rules/consistency.ts` as a plain weekly count vs median of prior 8 weeks (gate: >=4 weeks data, >=2 planned days/week): `"N sessions this week. Your usual is M."`
- Renamed internal `streak` counter variable in `src/services/compass/rules/stalled-lift.ts` to `run`.
- Kept `streak` field in `src/storage/repositories/reminders.ts` readable only for stored-data compatibility (not rendered in UI).
- Removed streak-only test files: `__tests__/streak.test.ts`, `__tests__/streak-forge.test.ts`, `__tests__/streak-forge-storage.test.ts`, `__tests__/streak-x4-grace.test.ts`.
- Updated affected test files: `__tests__/non-ui-master-suite.test.ts`, `__tests__/completed-workout.test.ts`, `__tests__/progress-data-integrity.test.ts`, `__tests__/forge-calendar.test.ts`, `__tests__/home-north-star.test.tsx`, `__tests__/home-active-workout.test.tsx`, `__tests__/home-load-isolation.test.tsx`, `__tests__/home-rollover.test.tsx`.
- Added `__tests__/v2-no-streak-strings.test.ts` and `__tests__/v2-consistency-rule.test.ts`.

## Remaining `streak` Hits in `src/`
- `src/storage/repositories/reminders.ts` — legacy stored field compatibility (never exposed in UI).
- `src/services/notifications.ts` — legacy notification IDs cancelled on startup.
- `src/services/compass/rules/consistency.ts` — comment only (`No run/streak to protect`).
