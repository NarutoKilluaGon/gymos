# Forge + Nourish Audit, Prioritized Remaining Flaws & Natural-Language Plan

**Branch:** `codex/forge-nourish-handoff`  
**Baseline:** `codex/progress-data-fixes` @ `64fdcf0`  
**Audience:** Engineering / ChatGPT review handoff  
**Date:** 2026-12-21

---

## 1. Fixes Already Landed & Why Each Solution Was Chosen

### Review Fixes (`4e1afd9`, `ba73401`)
| Issue | Root Cause | Solution Chosen | Why This Is the Best Solution |
| --- | --- | --- | --- |
| **100× food portion bug** (`"1 serving Paneer"` on 300 kcal/100 g → 3 kcal) | `resolvePortionScale` divided serving count `1` by metric `baseAmount` (`100`) when unit was missing or `"serving"`. | In `src/services/nourish/portion-math.ts`, metric bases (`g`/`kg`/`oz`/`lb`/`ml`/`l`) return `needs_conversion` for bare numbers and `"serving"`/`"servings"`. | Refusing to guess prevents silent 100× errors while keeping explicit mass/volume scaling (`150 g / 100 g = 1.5×`) exact and deterministic. |
| **Timed exercise `reps` vs `durationSec` mismatch** | UI wrote `reps: 60`, while `setDurationSec` prioritized stale `durationSec: 0` after a swap. | In `src/services/forge/ops.ts`, `setSetValues` keeps `durationSec` and `reps` synchronized whenever `resolveMeasurementKind(exercise) === "timed"`. | Single write-time invariant ensures every existing UI field, legacy reader, and PR/history formula always agrees with zero migration risk. |
| **Confidence upgrade & lost recipe provenance on reuse** | `rememberFoods` dropped `confidence`/`provenance`, `logSavedMeal` dropped recipe metadata, and `savedFoodToDraft` lacked additive fields. | Persisted `confidence`, `provenance`, `basis`, `recipeId`, `recipeVersion`, and `nutrientCoverage` through `DraftItem` → `Meal`/`NewMeal` → `RememberedFood` → `savedFoodToDraft`. | Preserving metadata at every boundary guarantees an estimate stays an estimate forever and prevents reuse from manufacturing false certainty. |
| **Complete-day tracking disconnected** | Storage repository existed, but `useNourish`, `TodayView`, and `InsightsView` didn't read/write it or reopen days on edits. | Wired `dayStatus` into `useNourish`, reopened days as `partial` on every food mutation route, added a **Mark day complete / Reopen** control in `TodayView`, and filtered `InsightsView` averages to confirmed complete days. | Explicit user confirmation is the only honest way to distinguish "breakfast-only" from "complete low-intake day". |
| **Target change rewrote yesterday** | First `withChange` wrote only today's target, and `getEffectiveTargetForDate` fell back to `sorted[0]` backwards in time. | `withChange` snapshots the **previous** target dated yesterday before recording the first change; `getEffectiveTargetForDate` never applies future snapshots backwards (`fromHistory: false`). | Keeps historical comparisons immutable while remaining 100% additive for legacy settings without `targetHistory`. |
| **Direct repeat copy without preview** | `TodayView.repeatPrevious` immediately called `actions.repeatInto`. | Replaced with `previewRepeatDayMeals` + confirmation `Alert` showing target day, quantities, and duplicate flags, then `actions.copySelected` (leaving destination day `partial`). | Low-churn, zero-new-modal dependency fix that prevents accidental duplicate logs and preserves the existing double-tap guard. |

### Natural-Language Fixes (this commit)
| Issue | Root Cause | Solution Chosen | Why This Is the Best Solution |
| --- | --- | --- | --- |
| **Food around workouts hijacked as cardio** | `looksLikeCardio` matched bare words like `"workout"`, `"run"`, `"walk"` regardless of context. | Added `FOOD_AROUND_WORKOUT_PATTERN` + `FOOD_QUANTITY_CUE_PATTERN` guard in `src/services/nourish/cardio.ts`. | Keeps `"1 cup oats after workout"` and `"protein shake post run"` in the food logger without losing real cardio inputs. |
| **Negated cardio opened cardio logger** | No negation check existed (`"didn't walk today"` matched `"walk"`). | Added `NEGATED_CARDIO_PATTERN` guard. | Prevents accidental logging from natural diary-style notes. |
| **Bare `"floor"`/`"step"` triggered cardio** | `EXTRA_CARDIO_TERMS` matched without numeric context (`"1 floor cake"`). | Require numeric context when only `"floor"` or `"step"` matches. | Eliminates false positives on food names while keeping `"10 floors"` and `"8000 steps"` working. |
| **Compound duration dropped hours** (`"1 hr 30 min walk"` → `30 min`) | `minsMatch ? ... : hoursMatch ? ...` was mutually exclusive. | Sum `hoursMinutes + rawMinutes` in `estimateCardio`. | Fixes a silent 3× under-count on the most common workout duration format. |
| **`"5k run"` missed as distance** | Distance regex lacked shorthand `k` for runs/walks. | Added shorthand `\b(\d+(?:\.\d+)?)k\s*(?:run|jog|walk|race)\b` parser. | Matches real everyday phrasing with zero ambiguity. |
| **Meal-slot phrases polluted food names** | `"2 eggs for breakfast"` / `"dinner: dal chawal"` left slot words inside segments. | Added `stripSlotPhrase` in `splitDescriptionSegments`. | Clean segment names improve local Food DB hit rate and reduce unnecessary AI calls. |
| **Combined dishes & qualifiers split wrongly** | Missing common dishes (`mac and cheese`, `bread and butter`, `peanut butter and jelly`, `fish and chips`, `cookies and cream`, `butter chicken and naan`) and `"with no sugar"` split on `"with"`. | Extended `COMBINED_DISH_CONJUNCTIONS` and protected `NON_FOOD_MODIFIER_WITH` (`with no/zero/less/little/light/extra/half`). | Preserves semantic food identity locally before catalog lookup or AI fallback. |
| **Fuzzy unit false positives** | Distance `<= 2` on 4-char words turned `"plant"`/`"grass"`/`"boil"` into units. | Required exact match for `<= 4`-char units, added `FUZZY_EXCLUDED_FOOD_WORDS`, and tightened distance to `<= 1` for 5–7 char words. | Eliminates silent mis-parsing of food words into measurement units while keeping real typos like `"tablespon"` recoverable. |

---

## 2. Prioritized Remaining Flaws (Forge + Nourish USP)

Ordered by user impact on trust, speed, and correctness.

### P0 — Correctness & Trust (fix before calling v2 complete)
1. **Inline conversion prompt for `needs_conversion` in Nourish UI**
   - *Flaw:* When `resolveStage1` returns `needs-input` because a food is `per_100g` and the user typed `"1 serving Paneer"`, there is no dedicated inline gram/ml input asking "How many grams is 1 serving?".
   - *Fix:* In `ReviewSheet` (`src/components/nutrition/log-sheets.tsx`), render a compact numeric input (`grams` / `ml`) for `needs-input` rows with a clear `"Save as my serving size"` checkbox that persists `basis.servingMassG` on the `SavedFood` for future logs.
2. **Mixed food + cardio in one input line**
   - *Flaw:* `"100g chicken, 30 min walk"` currently routes entirely to either food OR cardio instead of splitting into both intents.
   - *Fix:* Add a two-lane sentence classifier returning `{ foodSegments: string[]; cardioSegments: string[] }`. When both are non-empty, open Review with a lightweight cardio chip/toast or sequential confirmation so neither entry is ever silently dropped.
3. **Today-only vs Also-update-plan modal on mid-session swap**
   - *Flaw:* `forge-session.tsx` supports safe mid-session swapping with Undo, but does not yet offer `"Also update plan"` with a summary diff of the template change.
   - *Fix:* Add a compact sheet triggered from `swapWith` when `session.planId && session.dayId` are present; default to `"Today only"` and never rewrite earlier completed sets or past sessions.
4. **Full-day target history in `saveNourishSettings` / `updateNourishSettings`**
   - *Flaw:* Direct callers of `saveNourishSettings` that bypass `withChange` won't automatically snapshot the prior target into `targetHistory`.
   - *Fix:* Inside `saveNourishSettings` / `updateNourishSettings` (`src/storage/repositories/nourish-settings.ts`), automatically append the previous target snapshot dated yesterday whenever `kcal`, `protein`, `split`, `cardioReturn`, or `weeklyRate` changes without an updated `targetHistory`.

### P1 — Speed & Core USP Flows (makes daily logging effortless)
5. **Usual-foods pin/hide & multi-add picker UI**
   - *Flaw:* `rankUsualFoods` and `buildMultiAddDrafts` exist and are tested, but `RecentFoods` (`src/components/nutrition/recent-foods.tsx`) still shows a flat horizontal strip with no pin/hide or multi-select.
   - *Fix:* Add a compact `"Usual foods"` sheet with checkboxes, per-item quantity stepper (`×0.5 / - / +`), pin/hide actions, and a single `"Add selected"` action converging on `saveDraft`.
6. **Personal household portions UI (`"My katori"`)**
   - *Flaw:* `savePersonalPortion` exists, but Kitchen/Saved UI does not let users create/edit personal portions with an optional gram/ml weight.
   - *Fix:* Add `"Add personal portion"` in `SavedSheet` / Kitchen view (name, label, optional g/ml, macros, honesty badge showing `Measured` vs `Estimated`).
7. **Meal-selection copy preview sheet (replacing Alert)**
   - *Flaw:* `Alert.alert` previews yesterday's meals cleanly, but does not let the user uncheck individual meals (e.g., copy breakfast & lunch, skip dinner).
   - *Fix:* Upgrade to a `CopyDaySheet` with per-meal toggles, destination date picker, duplicate badges, and a single `"Copy selected"` action backed by `actions.copySelected`.
8. **Forge equipment preset editor & `availableWeights` UI**
   - *Flaw:* Progression engine supports per-equipment increments and custom `availableWeights`, but users cannot edit them in Forge settings.
   - *Fix:* Add an `"Equipment increments"` section in Forge Settings (dumbbell step, machine stack step, barbell micro-plates, plus per-exercise Advanced override).
9. **Consistent `sourceDisplayLabel` badges across Nourish UI**
   - *Flaw:* Legacy `"solid"` / `"estimate"` wording still exists in older display paths.
   - *Fix:* Replace badge text with `sourceDisplayLabel(meal.provenance)` and `qualitativeUncertainty(meal.confidence)` everywhere.

### P2 — Polish, Accessibility & Release Hardening
10. **Rewards mute toggle & primary summary metric selector in Settings**
    - *Flaw:* `evaluateMilestones` supports `muted`, and Nourish summary is calmer, but users need Settings toggles for muting celebrations and choosing their preferred primary summary metric (calories remaining / logged / protein).
11. **Packaged-food barcode/label entry**
    - *Flaw:* Not yet implemented (intentionally deferred behind portion math & provenance correctness).
    - *Fix:* Integrate barcode lookup (e.g., Open Food Facts) with editable review, no-match manual fallback, and `provenance.category = "product_label"`.
12. **Real-phone validation & task timing benchmarks**
    - *Flaw:* Automated Jest/lint/typecheck cannot verify keyboard overlap, touch targets, VoiceOver/TalkBack labels, reduced motion, background rest-timer notifications, cold-start scrolling with 1,000+ entries, or real user task speed.

---

## 3. Natural-Language Nourish + Cardio Failure-Case Matrix

| Input | Old Behaviour (Failure) | Current / Proposed Behaviour | Priority |
| --- | --- | --- | --- |
| `"1 cup oats after workout"` | Routed to Cardio (lost food) | Fixed → Food logger (`1 cup oats`) | Fixed now |
| `"protein shake post run"` | Routed to Cardio | Fixed → Food logger | Fixed now |
| `"didn't walk today"` / `"no cardio"` | Opened Cardio logger | Fixed → Ignored by cardio router | Fixed now |
| `"1 floor cake"` / `"two step brownie"` | Falsely matched Cardio | Fixed → Food logger | Fixed now |
| `"1 hr 30 min walk"` | Calculated **30 min** (dropped hour) | Fixed → **90 min** | Fixed now |
| `"5k run"` | Missed distance | Fixed → **5 km** | Fixed now |
| `"2 eggs for breakfast"` | Kept `"for breakfast"` in segment name | Fixed → `"2 eggs"` (slot `"Breakfast"`) | Fixed now |
| `"mac and cheese"` / `"bread and butter"` | Split into two separate foods | Fixed → Single combined dish | Fixed now |
| `"coffee with no sugar"` | Split into `["coffee", "no sugar"]` | Fixed → Single qualified segment | Fixed now |
| `"100 plant"` / `"1 grass"` / `"2 boil"` | Fuzzy-matched into units | Fixed → Rejected by unit matcher | Fixed now |
| `"100g chicken, 30 min walk"` | Drops chicken, opens Cardio | **Proposed (P0):** Two-lane classifier returning both food & cardio intents | P0 |
| `"1 serving Paneer"` (saved per 100 g) | Computed 3 kcal (100× off) | Fixed in math (`needs_conversion`); **Proposed (P0):** inline grams prompt in `ReviewSheet` | P0 |
| `"200g rice (cooked)"` vs `"(raw)"` | Parenthetical glued to food name | **Proposed (P1):** Extract `state: "raw" \| "cooked"` modifier before catalog match | P1 |
| `"2 katori dal, 3 roti, 1 glass lassi"` (Hinglish) | Partial/AI fallback if singular/plural varies | **Proposed (P1):** Expand Hinglish synonym table (`roti/chapati/phulka`, `dahi/curd`, `sabzi/subzi`) | P1 |
| `"half plate biryani, extra raita"` | `"half plate"` works; `"extra raita"` ambiguous | **Proposed (P2):** Recognize qualifier words (`extra`, `light`, `half`, `double`) as portion hints in Review | P2 |
| `"30 min zone 2 on treadmill at 6 kmh 3% incline"` | Works unless `6km/h` formatting differs | **Proposed (P2):** Support `"10 min warm up + 20 min run"` multi-segment cardio splitting | P2 |

---

## 4. Verification Summary

- **TypeScript:** `npm run typecheck` (`tsc --noEmit`) — verify after commit.
- **Lint:** `npm run lint` (`expo lint && node ./scripts/lint-quiet.js`) — verify after commit.
- **Focused suites:** `nl-nourish-cardio-edge-cases.test.ts`, `review-fixes-regressions.test.ts`, `step00`–`step09` suites.
- **Device verification:** Pending real phone testing (keyboard, touch, screen reader, reduced motion, background rest timer, realistic long history).

---

## 5. Strict & Obscure NL Hardening Pass (Second Iteration)

After deeper adversarial testing of both Nourish and Cardio natural-language inputs, these additional failure modes were reproduced and solved:

| Input / Case | Failure Mode | Solution Chosen | Why This Is the Best Solution |
| --- | --- | --- | --- |
| `"100g chicken, 30 min walk"` | Mixed food + cardio dropped the food entirely | Added `classifyMixedInput` (`src/services/nourish/intent-classifier.ts`) and wired it into `useFoodLogger.submit` | Separates every segment into food vs cardio lanes so neither entry is silently lost. |
| `"200g rice (cooked)"` / `"150g chicken (raw)"` | Parenthetical state polluted lookup name | Added `extractStateHint` returning `state: "raw" \| "cooked"` | Preserves the raw/cooked distinction required for accurate nutrition basis without confusing catalog search. |
| `"dozen bananas"`, `"half a dozen eggs"`, `"pair of eggs"` | Count idioms ignored | Added explicit idiom parsing (`12`, `6`, `2`, plus `N dozen`) | Matches real human typing cleanly with zero AI cost. |
| `"2 x 200ml milk"`, `"2 bowls of 150g dal"`, `"3x roti"` | Multipliers misread or dropped | Added multiplier-unit parser (`2 * 200 ml = 400 ml`) | Prevents classic 2× under-logging when users type packaged multi-packs or repeated portions. |
| `"2-3 rotis"`, `"100-150g paneer"` | Ranges failed or pretended precision | Flagged `isRange: true, rangeMin, rangeMax` using midpoint | Gives a usable starting estimate in review while honestly marking it as a range. |
| `"few almonds"`, `"a splash of milk"` | Vague quantities crashed or looked exact | Flagged `ambiguousQuantity: true` | Keeps the review honest so the user can enter a real portion before saving. |
| `"protein bar 200 kcal"`, `"shake (180 cal)"` | Calorie annotations risked being parsed as servings | Added `extractExplicitKcal` before numeric parsing | Separates stated energy from portion counts reliably. |
| `"7up"`, `"50-50 biscuits"` | Numeric brands parsed as quantity `7` / range `50-50` | Added `BRAND_NUMBER_DISHES` protection | Eliminates absurd quantities on common branded foods. |
| `"-2 eggs"`, `"0 rotis"` | Negative/zero quantities passed through | Flagged `invalidQuantity: true` | Rejects impossible entries before they reach portion math. |
| `"1000m swim"`, `"1:15 run"` | Meters missed; `H:MM` duration ignored | Added meters→km conversion (strictly non-`min`) and `H:MM` duration parsing | Covers swimmers, track runners, and stopwatch-style logs accurately. |
| `"-20 min walk"`, `"999 hr run"`, `"500 km walk"` | Absurd/negative numbers produced wild kcal | Added bounds rejection (`minutes <= 1440`, `distanceKm <= 300`, no negative values) | Prevents accidental typos from distorting daily calorie totals. |
| `"runny eggs"`, `"walking tacos"`, `"cycling club meeting"` | Food/event phrases matched cardio stems | Added `NON_CARDIO_FALSE_POSITIVES` guard | Prevents false-positive cardio redirects on normal phrases. |
| `"10 min cycling + 20 min walk"` | Only first activity estimated | Added `estimateCardioSegments` | Enables multi-activity workout logging in one line. |
| Direct `saveNourishSettings` / `updateNourishSettings` bypassing `withChange` | Could overwrite yesterday's comparison | Added `preservePreviousTargetHistory` inside `src/storage/repositories/nourish-settings.ts` | Closes the repository bypass hole so target history stays immutable regardless of caller. |
