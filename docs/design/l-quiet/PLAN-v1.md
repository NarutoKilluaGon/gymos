# GymOS v1 Architecture & Implementation Plan (`docs/design/l-quiet/PLAN-v1.md`)

## Home hierarchy update — 2026-12-20

- Put today's workout and nutrition in two clear surface cards above secondary activity rows. Move the editable North Star below daily actions and reduce its headline size. The daily-use screen prioritizes doing; the goal remains available as context.
- Home's Log meal and first-meal checklist action open the shared food sheet directly. Saving refreshes Home totals, recent activity, and logged-day indicators without navigating away.
- Show protein alongside calories. Use the shared nutrition defaults while settings load. Recent meals use their saved timestamps rather than an invented current time.
- Give module actions a minimum 44-point height and explicit accessibility labels. The module title opens its full page separately from its logging action.
- Keep the existing warm palette and module accents; use spacing and hierarchy rather than extra effects. Phone-device validation is still required.

## Faster food logging update — 2026-12-20

- Nutrition Today and Home's food sheet show up to six recent individual foods, with portion and calories visible. Tap a food to open the existing portion review, then confirm to save. No estimation request is needed.
- Choices come from the last 30 days up to the selected diary day. Keep the latest entry for each food name and portion; exclude entries with missing macros and combined meals (available through Saved).
- Reuse the original nutrients and confidence. Confirming creates a new entry; editing its portion does not alter history. The destination day is captured when review opens, including across midnight.
- Hide the shortcuts while typing in Nutrition. Home no longer opens the keyboard automatically, leaving shortcuts visible first.
- This improves the known-food path; it does not replace free-text logging, Saved meals, or manual entry. No claim of measured speed or retention improvement until user testing.

## Progress feedback update — 2026-12-20

- **Weight trends:** use the median of slopes between recent daily readings, instead of only the first and last readings. Require 6 distinct weigh-in days spanning at least 14 calendar days within the last 28 days, including a reading in the last 7 days. These are product evidence gates, not clinical thresholds. One unusual reading has less influence; insufficient or stale data shows an explanation.
- **Calorie targets:** remove automatic numeric changes derived from weight slope. Manual target editing remains. Weight alone and food logs of unknown completeness cannot justify a precise adjustment.
- **Weekly nutrition read:** label totals as logged food, acknowledge missing entries, and ask users to review protein logs before adding food.
- **Sleep/training insight:** pause it. The old rule compared unlike workouts and counted only low-volume sessions. Reintroducing it requires comparable workouts, complete sleep windows, and all eligible sessions in both comparison groups.
- **Not yet addressed:** diary completion status, the other Compass rules, and visual redesign. This update does not validate every insight in the app.


This plan coordinates the execution of **Master Prompt 3: GymOS v1 Release Readiness, Data Instrumentation, Module Polish, Body, and Compass**.

---

## 1. Locked Architectural Decisions

1. **Third Corner Module: Compass**:
   - Read-only progress and findings engine answering "what does my data mean and am I heading toward my north star?".
   - Deterministic and completely on-device. No AI, no cloud dependencies, no data leaves the device.
   - Non-causal copy: uses observational terms ("tended to", "associated with", "compared to"), never causal claims ("because", "caused by", "proves").

2. **Five Primary Tabs**:
   - **Home · Forge · Nourish · Compass · Hub**
   - Active Indicators (5×5 circle dot, radius 2.5):
     - Home: `Q.color.ink` (neutral)
     - Forge: `Q.accent.ember` (`#F0A04B`)
     - Nourish: `Q.accent.sage` (`#8CC5A2`)
     - Compass: `Q.accent.brass` (`#C9A25A`)
     - Hub: `Q.color.mute` (`#8F8A80`) or brass 50%
     - North Star Icon: `Q.accent.brass` (`#C9A25A`)

3. **Color Tokens & Module Accents**:
   - New Accent: `orchid` (`#B79AE8`) for Sleep.
   - Move: `periwinkle` (`#93A9F2`).
   - Water: `cyan` (`#6CC4D8`).
   - Supplements: No accent (ink dot / mute).
   - Red (`#E5534B`): Strictly reserved for over-budget states, destructive dialog confirmations, and error states.

4. **Sheets vs. Pages Hierarchy**:
   - **Bottom Sheet (≤ 1 min tasks)**: Quick water log, weigh in, single note, confirmation dialogs.
   - **Full Pages**: Browsing, reviewing, deep-reading (Workout History, Session Detail, Records, Food Library, Exercise Library, Compass sub-views, Sleep/Move/Supplements module pages).

5. **Ownership Principle**:
   - Food Library → Nourish Kitchen (`Foods` / `Saved` / `Meals` / `Recipes`).
   - Exercise Library → Forge Plan & exercise picker.
   - PRs & Workout History → Forge.
   - Body (Measurements & Photos) → Entry from Home "Body" link; Review in Compass → Body.
   - Hub: Retains only system settings, reminders, feature modules toggle, data backup/import, legal/about, and direct shortcuts.

6. **Body Independence**:
   - Measurements, bodyweight, and progress photos are decoupled from workouts. Any item can be logged independently.

---

## 2. Batch Execution Breakdown

1. **Batch R: Release Blockers**:
   - R1: Identity & build configuration (`app.json` bundle ID, `eas.json`, build profiles).
   - R2: Permissions rationale strings (`expo-sensors`, `expo-image-picker`, `expo-notifications`).
   - R3: Template cleanup, asset verification, dependency pruning, and hex token cleanup.
   - R4: Global `ErrorBoundary`, offline data export link, local error log, opt-in Sentry reporting.
   - R5: Strip/guard console statements behind `__DEV__`.
   - R6: Medical advice disclaimers and calorie/weight-rate safety floors.
   - R7: Full storage export/wipe/import round-trip test; storage spec documentation (`docs/storage.md`).
   - R8: Legal URLs, open source licenses, Hub → About.

2. **Batch E: Instrumentation**:
   - E1: Append-only domain event types (`supplement.*`, `plan.*`, `deload.toggled`, `target.changed`, `steps.recorded`, `photo.*`, `module.toggled`).
   - E2: Additive fields with safe defaults (`Measurement.side`, `ProgressPhoto.kind/pose/sessionId`, `Supplement.startedOn/timing`, `NorthStar.structuredMetric`, set timestamps).
   - E3: Instrumentation test suite.

3. **Batch P: Module Pages (Sleep, Move, Supplements)**:
   - Shared primitives: `ModulePage`, `HeroStat`, `WeekBars`, `EntryList`.
   - Sleep: Orchid accent, last night duration, target tick, variability indicator, session list.
   - Move: Periwinkle accent, step goal progress, honesty regarding background counting on Android.
   - Supplements: Neutral accent, daily check list, 30-day dot adherence visualization, stack management.

4. **Batch L: Libraries (Food & Exercise)**:
   - Unified search-first library pattern (`src/components/ds/library-*`).
   - Food library consolidated in Nourish Kitchen.
   - Exercise library reached from Forge Plan and Exercise picker.

5. **Batch H: Forge History, Session Detail, Records**:
   - H1: Virtualized week-grouped history with search filter ("Find").
   - H2: Full-page Session Detail with workout photo, set hairlines, and volume comparison.
   - H3: Full-page Records view categorized by exercise and muscle group.

6. **Batch B: Body (Measurements & Photos)**:
   - B1: Home action link "Body" opening 3-tab sheet (Weigh in, Measure, Photo).
   - B2: Independent part measurement with Left/Right toggle.
   - B3: Progress photos vs. Workout selfies separation.

7. **Batch C: Compass Module**:
   - C1: 5-tab QuietTabBar navigation.
   - C2: Compass dashboard (Headline North Star pace, This Week findings, Numbers comparison, What Changed timeline, Body summaries, Records).
   - C3: Single-hue detail charts.
   - C4: Deterministic findings engine (`src/services/compass/`) with rule gates and copy constraints.

8. **Batch X: Extra Improvements**:
   - Backgrounded rest timer with local notification.
   - In-session progression suggestions.
   - Plan-aware streak grace rules.
   - Accessibility and responsive audits.
