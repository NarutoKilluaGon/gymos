# Batch B Verification Notes: Body (measurements and photos)

**Date**: 2026-10-16
**Branch**: `release/v1`
**Status**: PASS

---

## 1. Scope and Requirements

Batch B delivers the Body entry and review capabilities to the Quiet standard:
- **7.1 Entry**:
  - Replaced the Home action link "Weigh in" with **"Body"**.
  - Opens a short sheet (`BodySheet`) with three text-tab actions: **Weigh in · Measure · Photo**. Each saves independently in one flow.
  - Preserved the existing weigh-in behavior and its event emission.
  - **Measure**:
    - Part picker pre-selecting last-used part (defaulting to biceps) with text tabs (Biceps, Waist, Chest, Thigh).
    - Numeric field adhering to the user's length unit preference (`in` or `cm`).
    - Remembered **Left / Right** text toggle for arms and thighs.
    - Single ink "Save" button. Never requires a photo, weight, or workout.
    - Backdating supported via a date text link.
  - **Photo**:
    - Choose Take / Choose via `expo-image-picker`.
    - Pose selection as text tabs (Front, Side, Back, Free).
    - Optional note input.
    - Stored privately via `progress-photos` service with additive `kind` and `pose`.
  - **Workout selfie**:
    - In `SummarySheet` ("Workout done"), added quiet text link **"Add a photo"**.
    - Saves a `kind: "workout"` photo linked by `sessionId`.
    - Shown full-width on `SessionDetailView` with "Remove photo" action.
    - Workout photos are never included in progress comparisons.
- **7.2 Export**:
  - Excluded photos from export file by default (`includePhotos: false`).
  - Added "Include photos" text toggle to `ExportSheet` with size estimate (`estimatePhotosExportSize`).

---

## 2. Component Deliverables

| Requirement | Spec | Implementation | Status |
|---|---|---|---|
| Home link "Body" | Replace "Weigh in" with "Body" text link | Updated `src/app/index.tsx` actions row | PASS |
| 3-tab BodySheet | Short sheet: Weigh in · Measure · Photo | Implemented `src/components/quick-add/body-sheet.tsx` | PASS |
| Independent Measure save | Part tabs, length unit, remembered side | Implemented in `body-sheet.tsx` with preferences persistence | PASS |
| Remembered part & side | Biceps/Waist/Chest/Thigh; Left/Right persisted | Persisted via `@gymos/measurements/last-part` & `last-side` | PASS |
| Photo take/pick | Take / Choose, poses, optional note | Implemented with `expo-image-picker` and private document storage | PASS |
| Workout selfie | "Add a photo" quiet text link on workout done | Added to `SummarySheet` in `forge-sheets.tsx`, linked by `sessionId` | PASS |
| Workout photo in detail | Full-width display + Remove link | Displayed in `SessionDetailView` under header stats | PASS |
| Export photo exclusion | Default exclude photos; toggle with size | Implemented in `src/services/export.ts` and `src/components/hub/export-sheet.tsx` | PASS |

---

## 3. Verification & Test Suite

- **Unit tests**: `__tests__/batch-b-body.test.tsx` (11 tests covering measurement independence, side/part persistence, workout selfie linkage, progress comparison filtering, legacy photo normalization, and export toggle).
- **All tests passing**: 97 test suites passed, 935 tests passed.
- **Typecheck**: 0 errors (`npm run typecheck`).
- **Lint**: 0 errors (`npm run lint`).
- **Color literal gate**: 0 occurrences outside `quiet.ts` (`grep -rEn "#[0-9a-fA-F]{3,8}\b|rgba?\(" src`).
