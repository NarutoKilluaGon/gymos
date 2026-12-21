# Batch P Verification Notes: Module Page Pattern, Sleep, Move, Supplements

**Date**: 2026-10-16
**Branch**: `release/v1`
**Status**: PASS

---

## 1. Shared ModulePage Pattern (`src/components/ds/`)
- **`HeroStat` (`src/components/ds/hero-stat.tsx`)**:
  - `numeralHero` styling: 48px, line height 48, letter spacing -1.5, `ink` (#E8E4DF).
  - `unit` styling: 13px, mute (#8E887F).
  - `sentence`: 14px, mute (#8E887F).
  - `isOverBudget` support: switches numeral color to `crimson` (#C45A4C).
- **`WeekBars` (`src/components/ds/week-bars.tsx`)**:
  - 7 columns representing Sunday to Saturday.
  - Accent-colored bars (`orchid`, `periwinkle`, or `ink`) on `line` track (#23211E) with radius 2.
  - 1.5px `ink` target tick line across the chart at proportional height when target is defined.
  - Weekday letters 12px mute below each bar; current day letter highlighted in `ink` 600 weight.
- **`EntryList` (`src/components/ds/entry-list.tsx`)**:
  - Hairline rows with `line` borderBottom.
  - Title: 16px weight 500, `ink`.
  - Subtitle: 13px, `mute`.
  - Value: 14px, `listValue` (#A6A097).
- **`ModulePage` (`src/components/ds/module-page.tsx`)**:
  - Top header: module name in accent color (meta13 600), context text in mute on the right.
  - Back button (chevron) rendered when `onBack` is passed.
  - Full width 58dp primary ink button at the bottom (`primaryAction`).
  - Unit tests in `__tests__/ds-module-page-primitives.test.tsx` (6 tests passing).
- **Result**: PASS

---

## 2. Sleep Module (`src/app/sleep.tsx`)
- **Accent**: `orchid` (`#9E8BB8`).
- **Hero**:
  - Displays last night's duration (e.g. `7 h 12 min`) or `--` when no sleep is logged yet.
  - Sentence compares duration to the 7-day average ("23 min less than your average", "No sleep logged yet.").
- **Primary Button**:
  - Toggles between "Going to sleep" and "I'm awake" based on active session state.
- **WeekBars**:
  - 7 daily bars for the past week with an 8h default target tick.
  - Bedtime variance footnote: "Bedtime varied by X h Y min this week" (hidden if fewer than 3 nights).
  - Target editable via header context action (`Target 8h`), persisted in preferences, emitting `target.changed`.
- **Entry List**:
  - Lists sleep sessions with date, time interval ("11:00 PM to 06:30 AM"), duration, and delete action link with confirm dialog.
- **Home Integration**:
  - "Sleep" action link navigates to `/sleep`.
  - Home module row for Sleep conditionally rendered only if sleep was logged in the past 7 days.
- **Result**: PASS

---

## 3. Move Module (`src/app/move.tsx`)
- **Accent**: `periwinkle` (`#8B9EB8`).
- **Pedometer & Step Capture Findings**:
  - Under Expo SDK 57 on Android, `Pedometer.getStepCountAsync` is unsupported for historical range queries. Live counting is available while GymOS is running via `watchStepCount`.
  - The UI honestly displays: "Counted while GymOS is running" and labels step totals with "(approx.)" on Android.
- **Hero**:
  - Displays today's steps vs goal (e.g. `6,200 to go` or `Goal reached`).
- **WeekBars**:
  - 7 daily step bars with goal tick line and footnote "Days at goal this week: X of 7".
- **States Handled**:
  - Unavailable: "Step tracking is not supported on this phone."
  - Blocked: "Physical activity permission was denied." with "Open settings" action link.
  - Not granted: "Step tracking is not enabled." with "Enable step tracking" button.
- **Goal Editing**:
  - Context action in header (`Goal 8,000`), persisted to preferences, emitting `target.changed`.
- **Result**: PASS

---

## 4. Supplements Module (`src/app/supplements.tsx`)
- **Accent**: Pure ink (`#E8E4DF`) / no color accent.
- **Today Checklist**:
  - 24px circle check with 1.5px border (`lineStrong`), filled `ink` with check icon when taken.
  - Displays supplement name, dose, timing, and time taken in mute.
  - Tapping toggles log state with undo toast and emits `supplement.taken`.
- **Stack Section**:
  - Separated by hairline below Today.
  - Rows show name, dose, timing, started date ("Since 2 Oct"), and 30-day adherence visual.
  - 30-day adherence represented as 30 tiny 5px dots (`ink` when taken, `line` when not).
- **Modals**:
  - Add supplement modal: Name input, dose input, timing text tabs (Morning, With food, Pre-workout, Evening), primary ink "Add" button.
  - Detail/Edit modal: Edit name, dose, timing, purpose. Actions: "Stop" (sets `stoppedOn`, emits event), "Resume", and "Archive" (with confirm dialog).
- **Hub & Home Integration**:
  - Home supplements row remains functional.
  - Hub supplement link routes directly to `/supplements`.
- **Result**: PASS

---

## 5. Verification Gates
- `npm run typecheck`: PASS (0 errors)
- `npm run lint`: PASS (0 errors)
- `npx jest`: PASS (94 suites, 911 tests passing)
- Grep gate (`grep -rEn "#[0-9a-fA-F]{3,8}\b|rgba?\(" src`): PASS (0 matches outside `src/constants/quiet.ts`)
