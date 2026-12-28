# GymOS v2 — Phase 3 Verification Notes (Unified Targets & Tokens D1/D4)

Date: 2026-12-28
Branch: `release/v2`

## Changes Completed
- Added D4 tokens to `src/constants/quiet.ts`: `sand` (`#D9B86C`), `rose` (`#E58F9C`), precomputed solid `tint` panels (~11% over `#141311`), and `track` colors (~20% over `#141311`).
- Measured WCAG contrast ratios against `#141311` (all >= 4.5:1):
  - `brass` `#C9A25A`: 7.78:1
  - `ember` `#F0A04B`: 8.70:1
  - `sage` `#8CC5A2`: 9.39:1
  - `periwinkle` `#93A9F2`: 8.13:1
  - `orchid` `#B79AE8`: 7.78:1
  - `cyan` `#6CC4D8`: 9.31:1
  - `sand` `#D9B86C`: 9.75:1
  - `rose` `#E58F9C`: 7.73:1
  - `red` `#E5534B`: 5.01:1
  - `ink` `#F2EEE6`: 16.05:1
  - `mute` `#8F8A80`: 5.41:1
- Added additive storage keys `@gymos/experiments` and `@gymos/start-snapshot` (`src/storage/constants.ts`) and `@gymos/water-target-ml` (`src/storage/repositories/preferences.ts`).
- Added events `experiment.started`, `experiment.finished`, `experiment.cancelled`, `experiment.resolved`, and `mood.logged` (`src/types/events.ts`).
- Created `src/types/experiments.ts`, `src/storage/repositories/experiments.ts`, `src/storage/repositories/start-snapshot.ts`.
- Created `src/services/targets.ts` (`getTargets`, `getEffectiveTarget`, `updateTargetValue`, `getTargetHistory`).
- Created `src/services/experiments/verdict.ts` (D5, D6 flagged `PROTEIN_MIN_G_PER_KG = 0.8`, D8 minimums, pure verdict engine).
- Created Target detail page `src/app/target/[key].tsx`.
- Added `__tests__/v2-targets.test.ts` and `__tests__/v2-experiment-verdict.test.ts`.
