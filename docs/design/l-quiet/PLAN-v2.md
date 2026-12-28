# GymOS v2 implementation

Base: `2eec683`, `codex/progress-data-fixes`. Requested branch: `release/v2`.
The supplied v2 specification and nine reference images are the acceptance contract.
Expo SDK 57 reference read before changes on 27 December 2026.

## Decisions

| Decision | Implementation intent |
|---|---|
| D1 | Allow one flat tinted hero and one accent-filled primary button per screen. |
| D2 | Remove visible streaks and their logic; preserve legacy stored fields. |
| D3 | Add only expo-media-library for gallery saving. |
| D4 | Add sand, rose and solid module tints; measure contrast before acceptance. |
| D5 | No calorie experiments. Protein, steps, water, sleep, training days and supplements only. |
| D6 | Preserve calorie floor/rate clamp. Protein floor 0.8 g/kg is a flagged owner-confirmation placeholder. |
| D7 | Red only for Nourish over-budget, never Compass. |
| D8 | Minimum trial: training 21 days, body 28, nutrition/sleep/mood 14. |

## Baseline

The original typecheck fails: it includes unrelated nested worktrees in `output/` and has invalid fixtures in `non-ui-master-suite.test.ts`.
Scope TypeScript, ESLint and Jest to this application, leaving other worktrees untouched.
No tests are deleted or skipped. Root-suite baseline is being measured before feature edits.

## Verification policy

Each phase needs typecheck, lint, all tests, literal/copy gates, realistic web renders at the requested sizes and measured notes.
Unrendered or untested requirements are never marked PASS. Native photo export requires separate Android/iOS evidence.
No push or PR. Commit a phase only after its gates pass.
