# Batch L Verification Notes: Libraries (Food and Exercise)

**Date**: 2026-10-16
**Branch**: `release/v1`
**Status**: PASS

---

## 1. Scope and Requirements

Libraries exist for both Nourish (Food library) and Forge (Exercise library). Batch L elevates both libraries to the Quiet design system standard:
- First-class surfaces instead of hidden sheets.
- Search-first with 56dp outline search field.
- Horizontally scrollable text tabs for category/muscle filtering.
- Hairline list items with name, subtitle, and right-hand values.
- Empty states showing "Recent" and "Most used" before searching.
- Full page detail views (not sheets) for food and exercise items.
- Archive and restore capabilities alongside permanent deletion.

---

## 2. Component Deliverables (`src/components/ds/`)

| Requirement | Spec | Implementation | Status |
|---|---|---|---|
| Search bar | 56dp height, outline border `lineStrong`, focus accent | `LibraryList` search box styled with `height: 56`, `borderWidth: 1`, `borderColor: Q.color.lineStrong`, turning to `accentColor` on focus | PASS |
| Category scope tabs | Horizontally scrollable text tabs, active tab underlined with accent line or highlighted | `LibraryList` scope tabs with horizontal scroll, active tab colored with `accentColor` and bottom hairline | PASS |
| Hairline list rows | Hairline divider, 16px title, 13px subtitle, right value | `LibraryList` rows with `borderBottomWidth: 1`, `Q.color.line`, 16px title `ink`, 13px sub `mute` | PASS |
| Empty-state groups | Recent (top 3) and Most used (top 3) sections when search query is empty | `recentItems` (sorted by `lastUsedAt`) and `mostUsedItems` (sorted by `uses`) rendered with section headers | PASS |
| Add new item | Outline or text link "+ New Food" / "+ New Exercise" | Header "+ New" action button styled in accent outline | PASS |
| Archived view & restore | Toggle to browse archived items with inline Restore action | "Archived" toggle button with badge count, inline "Restore" button on each row | PASS |
| Food detail view | Full-screen detail page, `HeroStat` calories, macros breakdown, usage stats, primary ink Log button, text links for Edit/Archive/Delete | `FoodDetailView` component with full-screen container, `HeroStat`, macro grid, usage count, primary ink Log button (58dp), and secondary action links | PASS |
| Exercise detail view | Full-screen detail page, top weight HeroStat, muscle group, equipment, est 1RM, last 3 sessions, `ExerciseProgressChart`, technique notes, text links for Edit/Archive/Delete | `ExerciseDetailView` component with `HeroStat`, metadata table, embedded `ExerciseProgressChart`, technique guide, and action links | PASS |

---

## 3. Data & Storage Integration

- **Custom Exercises (`src/storage/repositories/forge-settings.ts`)**:
  - Added optional `archived?: boolean` to `CustomExercise` and `CatalogExercise` in `src/types/forge.ts`.
  - Added `archiveCustomExercise(id)` and `restoreCustomExercise(id)` repository functions.
- **Saved Foods (`src/storage/repositories/saved-foods.ts`)**:
  - Added optional `archived?: boolean` to `SavedFood`.
  - Added `archiveSavedFood(id)` and `unarchiveSavedFood(id)` repository functions.
- **Backwards Compatibility**:
  - All existing saved foods and exercises without `archived` default to active (`!item.archived`). No schema migration needed.

---

## 4. Screen Integrations

- **Nourish Kitchen (`src/components/nutrition/kitchen-view.tsx`)**:
  - Integrated `LibraryList` on the `foods` tab with categories (All, Produce, Meat, Dairy, Grains, Snacks, Drinks, Condiments, Supplements).
  - Tapping a food item opens the full-screen `FoodDetailView`.
  - Removed outdated nested sheet for food detail.
- **Forge Plan (`src/components/workouts/forge-plan.tsx`)**:
  - Added "Exercises" header text link in the Plan screen.
  - Tapping opens the Exercise library using `LibraryList` with muscle group tabs (All, Chest, Back, Shoulders, Arms, Legs, Core, Cardio).
  - Tapping an exercise opens the full-screen `ExerciseDetailView` with historical PRs and progression chart.
  - Converted `ExercisePickerSheet` muscle filters into horizontally scrollable text tabs.
- **Hub (`src/app/hub.tsx`)**:
  - Cleaned up obsolete exercise and food library sheet triggers from the settings/hub list, directing users to the respective primary modules.

---

## 5. Verification & Test Suite

- **Unit tests**: `__tests__/batch-l-libraries.test.tsx` (7 tests covering `LibraryList`, `FoodDetailView`, `ExerciseDetailView`, `SavedFood` archive/restore, and `CustomExercise` archive/restore).
- **Test suite**: 95 suites passed, 918 tests passed.
- **Typecheck**: 0 errors.
- **Lint**: 0 errors.
- **Grep Gate**: 0 hardcoded colors outside `src/constants/quiet.ts`.
