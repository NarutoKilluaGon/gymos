# GymOS v2 — Phase 0 Verification Notes

Date: 2026-12-28
Branch: `release/v2`

## Phase 0 Bug Verification Table

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | North star not editable | FIXED NOW | `src/app/compass.tsx` headline card is pressable and opens shared `NorthStarEditorSheet` (`Sheet` primitive). `northStarProgress()` displays current value from latest matching measurement/weigh-in, target, and remaining amount. `src/components/dashboard/north-star-setup-card.tsx` supports measurement, lift, custom, and optional `by` date. |
| 2 | Supplements not working | FIXED NOW | Replaced hand-rolled `Modal`s in `src/app/supplements.tsx` with shared `Sheet` primitive. Added regression test `__tests__/v2-supplement-add.test.tsx`. |
| 3 | Photo preview missing | FIXED NOW | `src/components/quick-add/body-sheet.tsx` shows selected image preview with Retake, Choose another, and Remove before Save (`__tests__/body-sheet-photo-preview.test.tsx`). `src/components/workouts/forge-sheets.tsx` `SummarySheet` previews workout selfie before Save. |
| 4 | Compass headline math placeholder | FIXED NOW | Replaced placeholder math with `northStarProgress()` and real `baseline`/`targetValue` progress ratio in `src/app/compass.tsx`. Trajectory & projection chart delivered in Phase 4. |
| 5 | Zeros for missing data | FIXED NOW | `src/services/compass/stats.ts` formats `n === 0` as `"—"` and hides `diffText` when either window is empty. `compass.tsx` share fallback uses `"—"`. |
| 6 | Floating gear button / safe-area clipping | CANNOT REPRODUCE (gear) / FIXED NOW (safe-area) | No floating gear button exists in `src/app/` or `src/components/app-tabs.tsx`. Found and fixed missing `<Screen>` safe-area wrapper on Compass empty state (`src/app/compass.tsx`). Also removed the premature `bodyRows.length === 0` early return that hid Compass sections when no weight/waist existed yet. |
| 7 | Sleep unreachable | FIXED ALREADY | `/sleep` route exists, is registered in `app-tabs.tsx`, and is linked directly from Home quick actions (`src/app/index.tsx` line 714) regardless of module toggles. Home Sleep row appears once sleep is logged; Modules sheet will list all modules in Phase 11. |
| 8 | Hub old style | DEFERRED TO PHASES 8 & 11 | Tracked explicitly in Phase 8 (Visual refresh) and Phase 11 (Hub cleanup) per spec. |
| 9 | Raw IDs shown as names in Records | FIXED NOW | `src/services/exercise-display-name.ts` resolves library names with humanized fallback; wired into `src/components/workouts/records-view.tsx`. Unit tested in `__tests__/v2-exercise-display-name.test.ts`. |

## Gates
- `npm run typecheck`: PASS
- `npm run lint` (+ Quiet lint): PASS (0 errors, 6 pre-existing warnings)
- Jest targeted suites: PASS (pending full Phase 0 run)
