# Batch H Verification Notes: Forge History, Session detail, Records

**Date**: 2026-10-16
**Branch**: `release/v1`
**Status**: PASS

---

## 1. Scope and Requirements

Batch H brings the Forge History, Session Detail, and Records surfaces to the Quiet design standard:
- **Forge History (Forge tab)**:
  - Header sentence: `"${count} sessions this week · ${vol} ${unit}"`.
  - Training-days strip: `WeekStrip` with 5px ember dots for completed session days, with "Calendar" text link.
  - Sentence-case headers ("This week", "Last week", "12 Oct to 18 Oct").
  - 5px ember dot indicator for PR sessions.
  - Incremental list loading (initial 30 rows + "Load older workouts").
  - Inline "Find" search field that filters exercises and displays the best set on the right ("When did I last do skull crushers?").
  - Kept List/Grid view modes as flat text tabs.
- **Session Detail (Full Page)**:
  - Full-screen presentation (not a sheet).
  - Header with `exerciseTitle` (20px semi-bold), date and time in `mute`.
  - Stats row: duration, volume, sets, and PR count separated by hairlines.
  - Full-width workout photo (when attached) with "Remove photo" link.
  - Volume compare line ("Volume +6% vs your previous Push").
  - Exercises in hairline sections with sets ("3 × 8 · 22 lb"), 5px ember dot on PR sets, warm-ups and failure notes in `mute`.
  - Text links for "Repeat this workout", "Edit", and "Delete".
- **Records (Full Page)**:
  - Header text link "Records" in History opens the full-screen Records surface.
  - "New this month" section at the top.
  - Alphabetical exercise list with horizontally scrollable muscle group tabs.
  - Four record types per exercise: Heaviest weight, Estimated 1RM, Most reps, Best session volume with "+X over previous" delta.
  - Tapping an exercise opens the full-screen `ExerciseDetailView`.

---

## 2. Component Deliverables

| Requirement | Spec | Implementation | Status |
|---|---|---|---|
| Header sentence | `sentence` style: "4 sessions this week · 14,200 lb" | Implemented in `forge-history.tsx` with dynamic units and pluralization | PASS |
| Training-days strip | `WeekStrip` with ember dots + Calendar link | Reused `WeekStrip` with `Q.accent.ember` and `Calendar` text link | PASS |
| Sentence-case week headers | "This week", "Last week", then date ranges | Implemented in `groupedWeeks` grouping logic | PASS |
| PR ember dot | 5px ember dot on PR sessions and sets | 5×5px rounded dot in `Q.accent.ember` | PASS |
| Search / Find | Inline search field matching exercise names with best set on right | Inline 56dp outline search bar, displays `${weight} ${unit} × ${reps}` on right | PASS |
| Virtualization / pagination | Initial 30 sessions with incremental load | `visibleSessions` with initial limit of 30 and "Load older workouts" button | PASS |
| Full page Session Detail | Header stats, compare line, set hairlines, repeat link | `SessionDetailView` component in `src/components/workouts/session-detail-view.tsx` | PASS |
| Workout photo | Full-width photo under stats + remove link | Integrated in `SessionDetailView` with `getProgressPhotos` lookup | PASS |
| Repeat this workout | New session prefilled with exercises using atomic locking | Handled in `forge-app.tsx` via `createSessionIfNoneActive` | PASS |
| Full page Records | New this month, 4 record types, muscle tabs, exercise link | `RecordsView` component in `src/components/workouts/records-view.tsx` | PASS |

---

## 3. Verification & Test Suite

- **Unit tests**: `__tests__/batch-h-history-records.test.tsx` (6 tests covering SessionDetailView, volume comparison, RecordsView with 4 record types, HistoryView sentence, Find search, and Records view navigation).
- **Existing tests preserved**: `__tests__/forge-history-v2.test.tsx` (5 tests passing).
- **Test suite**: 96 suites passed, 924 tests passed.
- **Typecheck**: 0 errors.
- **Lint**: 0 errors.
- **Grep Gate**: 0 hardcoded colors outside `src/constants/quiet.ts`.
