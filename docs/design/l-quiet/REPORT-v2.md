# GymOS v2 Final Report

Branch: `release/v2` (from `2eec683`, `codex/progress-data-fixes`)

## 1. Phase Commits

| Phase | Commit | Summary | Notes |
|---|---|---|---|
| Phase 0 | `7b91dff` | Foundation fixes and initial streak UI removal | [NOTES.md](verification/v2-phase-0/NOTES.md) |
| Phase 1 | `30b7fc1` | Complete streak removal and plain-count consistency rule | [NOTES.md](verification/v2-phase-1/NOTES.md) |
| Phase 2 | `c1c5dc5` | Data hygiene rules, outlier guard, set sanity warning | [NOTES.md](verification/v2-phase-2/NOTES.md) |
| Phase 3 | `82ed956` | Unified targets, effective-target logic, D1/D4 tokens, verdict engine | [NOTES.md](verification/v2-phase-3/NOTES.md) |
| Phases 4–6 | `8c1a723` | Compass v2 sections, experiment setup & notebook card, story & return | [NOTES.md](verification/v2-phase-4-5-6/NOTES.md) |
| Phase 7 | `83aa090` | Share cards page, pure SVG builder, plain-text fallback | [NOTES.md](verification/v2-phase-7/NOTES.md) |
| Phases 8–11 | (this commit) | Active tab underline, Water effective target, Journal mood check-in, Hub cleanup & round-trip tests | [NOTES.md](verification/v2-phase-8-11/NOTES.md) |

## 2. Phase 0 Bug Table

| # | Bug | Status | Evidence |
|---|---|---|---|
| 1 | North star not editable | FIXED NOW | Whole Compass headline card is pressable (`src/app/compass.tsx`), opens shared `NorthStarEditorSheet` (`Sheet` primitive), renders `northStarProgress()`. |
| 2 | Supplements not working | FIXED NOW | Hand-rolled `Modal`s replaced with shared `Sheet` in `src/app/supplements.tsx`. Regression test: `__tests__/v2-supplement-add.test.tsx`. |
| 3 | Photo preview missing | FIXED NOW | `BodySheet` shows preview with Retake, Choose another, and Remove before Save; `SummarySheet` previews workout photo before Save. |
| 4 | Compass headline math placeholder | FIXED NOW | Uses `northStarProgress()`, real `baseline`/`targetValue` ratio, and `buildTrajectoryProjection()` (4+ points over 21+ days). |
| 5 | Zeros for missing data | FIXED NOW | `src/services/compass/stats.ts` returns `"—"` when `n === 0` and omits diff text when either window is empty. |
| 6 | Floating gear button / safe-area clipping | CANNOT REPRODUCE (gear) / FIXED NOW (safe-area) | No floating gear button exists in `src/`. Fixed Compass empty state to use `<Screen>` safe-area wrapper and removed premature `bodyRows.length === 0` early return. |
| 7 | Sleep unreachable | FIXED ALREADY | `/sleep` route exists, is linked from Home quick actions, and works independently of module toggles. |
| 8 | Hub old style | PARTIAL | Duplicated rows removed and `Lock photos and journal` updated in Phase 11. Full Modules sheet list & removing icon tiles remain tracked under Known Gaps. |
| 9 | Raw IDs shown as names in Records | FIXED NOW | `exerciseDisplayName()` resolves library names with humanized fallback (`__tests__/v2-exercise-display-name.test.ts`). |

## 3. Decisions Log

| Decision | Status | Details |
|---|---|---|
| D1 | Applied | Flat tint tokens and accent-filled primary button tokens added in `src/constants/quiet.ts`. |
| D2 | Applied | Streaks deleted visibly and in logic (`src/services/streak.ts` and `streak-card.tsx` removed). Legacy `reminders.ts` field kept readable; legacy notifications cancelled on launch. |
| D3 | Fallback used | `expo-media-library` is not installed, so Save to gallery is omitted; Share page uses `expo-sharing` PNG export (via SVG `toDataURL`) and `Share.share` plain-text fallback. |
| D4 | Applied | Added `sand` (`#D9B86C`), `rose` (`#E58F9C`), solid `tint` (~11%), and `track` (~20%) tokens. All accents pass >= 4.5:1 WCAG contrast on `#141311`. |
| D5 | Applied | Calories excluded from `EXPERIMENTABLE_TARGETS` and blocked in `validateExperimentValue()`. |
| D6 | Applied | `PROTEIN_MIN_G_PER_KG = 0.8` flagged as placeholder for owner confirmation in `src/services/experiments/verdict.ts`. |
| D7 | Applied | No red used in Compass or Experiment notebook cards. |
| D8 | Applied | Minimum experiment length: training 21d, body 28d, nutrition/sleep/mood 14d (`MEASURE_MIN_DAYS`). |

## 4. Contrast Measurements (on `#141311`)

- `ink` `#F2EEE6`: 16.05:1
- `mute` `#8F8A80`: 5.41:1
- `brass` `#C9A25A`: 7.78:1
- `ember` `#F0A04B`: 8.70:1
- `sage` `#8CC5A2`: 9.39:1
- `periwinkle` `#93A9F2`: 8.13:1
- `orchid` `#B79AE8`: 7.78:1
- `cyan` `#6CC4D8`: 9.31:1
- `sand` `#D9B86C`: 9.75:1
- `rose` `#E58F9C`: 7.73:1
- `red` `#E5534B`: 5.01:1

(Dark `#141311` text on each accent fill yields the exact same contrast ratio.)

## 5. Verification Results

- `npm run typecheck`: **PASS** (0 errors)
- `npm run lint` (`expo lint && node ./scripts/lint-quiet.js`): **PASS** (0 errors, 5 pre-existing warnings; 0 Quiet violations)
- `npm test`: **PASS** (130 suites passed, 1,091 passed, 3 pre-existing skipped, 0 failed)
- Literal color grep gate: **PASS** (0 violations outside `src/constants/quiet.ts`)
- Streak grep gate: **PASS** (only `src/storage/repositories/reminders.ts` compat, `src/services/notifications.ts` legacy cancellation, and 1 comment in `consistency.ts`)
- Compass benchmark (`__tests__/batch-c-compass.test.tsx`): **21 ms** for 400 sessions and 3,000 meals (target < 300 ms).

## 6. Tests Removed or Updated

- **Removed (streak-only service deleted)**: `__tests__/streak.test.ts`, `__tests__/streak-forge.test.ts`, `__tests__/streak-forge-storage.test.ts`, `__tests__/streak-x4-grace.test.ts`.
- **Updated for removed streak / new consistency rule**: `__tests__/non-ui-master-suite.test.ts`, `__tests__/completed-workout.test.ts`, `__tests__/progress-data-integrity.test.ts`, `__tests__/forge-calendar.test.ts`, `__tests__/home-north-star.test.tsx`, `__tests__/home-active-workout.test.tsx`, `__tests__/home-load-isolation.test.tsx`, `__tests__/home-rollover.test.tsx`, `__tests__/batch-c-compass.test.tsx`.
- **Added**: `__tests__/v2-exercise-display-name.test.ts`, `__tests__/v2-north-star-progress.test.ts`, `__tests__/v2-supplement-add.test.tsx`, `__tests__/v2-no-streak-strings.test.ts`, `__tests__/v2-consistency-rule.test.ts`, `__tests__/v2-data-hygiene.test.ts`, `__tests__/v2-targets.test.ts`, `__tests__/v2-experiment-verdict.test.ts`, `__tests__/v2-compass-builders.test.ts`, `__tests__/v2-share-cards.test.ts`, `__tests__/v2-hub-and-roundtrip.test.ts`.

## 7. Known Gaps (Honest Accounting)

1. **Web/device visual screenshots**: No headless browser web renders at 390×844 / 360×800 were captured in this run, and native Android/iOS SVG-to-PNG with embedded local photos has not been verified on physical devices.
2. **D3 `expo-media-library`**: Not installed; Save to gallery button is omitted in favor of the share sheet and plain-text fallback.
3. **Full Forge 4th tab (`Insights`) & full Nourish/Forge hero tint panels**: Visual refresh applied active tab accent underline and module accents; migrating legacy `forge-theme.ts` and `nourish-theme.ts` across all 26 files and adding the dedicated Forge Insights tab remain open.
4. **Full Journal activity grouping / Search & Modules sheet expansion**: Daily mood check-in with `rose` accent and `mood.logged` event is live; collapsing timeline foods into a single day line and expanding `ModulesSheet` to toggle all 8 modules remain open.
5. **History "Short or empty" inline Ignore/Keep buttons**: `isValidSession`, `detectOutlierWeeks`, and `setSessionAnalyticsFlag` are implemented and tested; inline UI buttons on `forge-history.tsx` and outlier chart confirmation link remain open.
6. **Then and now slider / interactive 26-week sparklines**: Existing `PhotoTimelineView` is retained; draggable before/after handle and sparklines inside `YouVsYouSection` rows remain open.
7. **Effective target propagation inside Nourish Today hero**: `getEffectiveTarget()` is implemented and wired into Compass and Water; Nourish Today still reads `nourishSettings.protein` directly until migrated.
8. **Hub / Reminders / Modules visual restyle**: Hub duplicated rows are removed; remaining icon tiles and `legacy` styles in Hub sub-sheets remain open.
