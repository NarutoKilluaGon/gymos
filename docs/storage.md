# GymOS Storage Specification & Schema Freeze (`docs/storage.md`)

This document defines the frozen storage schema for **GymOS v1.0.0**.
All persistence uses `@react-native-async-storage/async-storage` with keys prefixed by `@gymos/`.

---

## 1. Storage Compatibility Rules

1. **Additive & Optional**: Any schema evolution must be backwards compatible. New fields must be optional and have sensible defaults via normalizers.
2. **Never Rename or Delete Keys**: Existing keys remain readable. Do not change existing field meanings.
3. **No Lost Updates**: Multi-entity mutations use dedicated mutex locks (`createMutex()`) to prevent stale snapshot clobbering.
4. **Offline & Private**: All data is stored locally on-device.

---

## 2. Key Inventory & Data Shapes

### Core & Daily Activity
- **`@gymos/daily`** (`Record<string, DailyActivity>`):
  - Keyed by `YYYY-MM-DD`.
  - Shape:
    ```ts
    type DailyActivity = {
      date: string;
      water: WaterEntry[]; // { id, amountMl, timestamp }
      workouts: WorkoutSession[];
      meals: Meal[]; // Legacy meal entries
      sleep: SleepSession[]; // { id, startedAt, endedAt? }
      measurements: Measurement[]; // { id, type, value, unit, timestamp, date?, side? }
      journal: JournalEntry[]; // { id, text, mood?, timestamp }
    };
    ```

### Workouts & Forge
- **`@gymos/forge-settings`** (`ForgeSettings`):
  - Active routine, rest timer settings, plate calculator preferences, weight units.
- **`@gymos/routines`** (`Routine[]`):
  - User-defined workout routines and exercise templates.
- **`@gymos/custom-exercises`** (`CustomExercise[]`):
  - Custom user-created exercises.
- **`@gymos/prs`** (`Record<string, PersonalRecord>`):
  - Keyed by `exerciseId`. PR tracking for max weight, reps, volume.

### Nutrition & Nourish
- **`@gymos/meals`** (`Record<string, Meal[]>`):
  - Isolated daily meal storage keyed by `YYYY-MM-DD`.
- **`@gymos/nourish-settings`** (`NourishSettings`):
  - Daily calorie target, protein target, macro split ratio, cardio return factor, weekly weight rate, preferences/restrictions, and target change log.
- **`@gymos/nourish-feel`** (`Record<string, Record<string, 1 | 2 | 3>>`):
  - Satiety feel logs keyed by `dayKey` and occasion ID.
- **`@gymos/nourish-cardio`** (`Record<string, CardioLog[]>`):
  - Standalone cardio entries keyed by `dayKey`.
- **`@gymos/saved-foods`** (`SavedFood[]`):
  - Food library, saved meals, and recipe items with ingredients.
- **`@gymos/nourish-occasion-titles`** (`Record<string, string>`):
  - Custom user titles for eating occasions.
- **`@gymos/ai-estimate-cache`** (`Record<string, unknown>`):
  - Local cached AI food estimations.

### Habits, Steps & Body
- **Measurement dates**: `date` is the local `YYYY-MM-DD` the reading belongs to; `timestamp` remains the time the entry was created. New writes store both. Reads recover missing `date` fields from the containing daily storage key for older entries, without rewriting them. Charts, latest readings, goal progress, and undo use the measurement date. Unit conversions happen during calculation; stored values remain unchanged.
- **`@gymos/steps`** (`Record<string, number>`):
  - Daily step count totals keyed by `YYYY-MM-DD`.
- **`@gymos/progress-photos`** (`ProgressPhoto[]`):
  - Progress photo metadata (`{ id, uri, date, timestamp, note?, kind?, pose?, sessionId? }`).
- **`@gymos/supplements`** (`Supplement[]`):
  - Supplement stack (`{ id, name, enabled, createdAt, startedOn?, stoppedOn?, dose?, timing?, purpose? }`).
- **`@gymos/supplement-logs`** (`Record<string, Record<string, boolean>>`):
  - Keyed by `YYYY-MM-DD` -> `supplementId` -> `boolean` (taken/not taken).
- **`@gymos/north-star`** (`NorthStar`):
  - Goal title, motivation why, timestamp, and optional structured metric.

### System, Events & Telemetry
- **`@gymos/events`** (`AppEvent[]`):
  - Append-only event log (bounded to last 10,000 events) for analytics, journal timeline, and Compass findings.
- **`@gymos/modules`** (`EnabledModules`):
  - Feature module toggles (`workouts`, `nutrition`, `water`, `sleep`, `journal`, `bodyweight`, `measurements`, `supplements`, `progressPhotos`).
- **`@gymos/reminders`** (`ReminderPrefs`):
  - Local notification preferences and schedules.
- **`@gymos/onboarding-complete`** (`boolean`):
  - First-run onboarding completion state.
- **`@gymos/checklist-dismissed`** (`boolean`):
  - Whether the first-run checklist card on Home has been dismissed.
- **`@gymos/weight-unit`** (`"kg" | "lb"`):
  - User's global default weight unit.
- **`@gymos/error-log`** (`ErrorLogEntry[]`):
  - Local circular buffer of the last 20 errors.
- **`@gymos/share-crash-reports`** (`boolean`):
  - Opt-in toggle for crash reporting (default `false`).
- **`@gymos/last-export-at`** (`string`):
  - ISO timestamp of the last successful data backup export.
- **`@gymos/dismissed-export-nudge-at`** (`string`):
  - ISO timestamp when the export nudge was last dismissed.
- **`@gymos/compass/state`** (`CompassState`):
  - Shown and dismissed finding IDs with cooldown timestamps.

---

## 3. Storage Version
**Format Version**: `1`
**Schema State**: Frozen as of GymOS v1.0.0.
