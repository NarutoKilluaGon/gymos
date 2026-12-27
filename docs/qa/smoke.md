# GymOS End-to-End Smoke Test Script (`docs/qa/smoke.md`)

This document defines the manual QA verification run for **GymOS v1** (`release/v1`) under the L · Quiet design system.

---

## Pre-requisites & Environment
- **Device**: Physical Android or iOS device, or simulator (e.g. Pixel 8 / iPhone 15 Pro, 390×844 or 360×800 dp).
- **Target OS**: iOS 17+, Android 14+.
- **Clean State**: Clear app storage/cache or perform a fresh install.

---

## 1. Fresh Install & Onboarding
1. **Launch App**: Verify splash screen resolves directly to Onboarding.
2. **Onboarding Steps**:
   - Welcome & Philosophy screen: Observe quiet dark theme (`#101010` background, neutral ink, no marketing clutter).
   - Enter profile: Age, sex, height, weight (verify numeric steppers and keyboard dismissal).
   - Select primary goal: Hypertrophy / Strength / Fat Loss / Maintenance.
   - Set targets: Energy budget (kcal) and protein floor (g).
   - Tap "Finish Setup" (single primary ink button).
3. **Pass Criteria**:
   - Transitions smoothly to Home.
   - Initial onboarding checklist is visible on Home.
   - Five navigation tabs present at bottom: **Home · Forge · Nourish · Compass · Hub**.

---

## 2. Structured North Star
1. **Set North Star**:
   - On Home, tap the North Star Setup Card (brass star icon).
   - Observe suggested chips: "Waist 23 in", "Bench 60 kg", "Weight 68 kg".
   - Tap "Bench 60 kg". Verify input fields auto-populate: Metric = `bench_press`, Target Value = `60`, Unit = `kg`.
   - Save North Star.
2. **Pass Criteria**:
   - Home displays the North Star Card in quiet flat styling.
   - No color literals or loud banners; brass icon indicator.

---

## 3. Meal Logging (Nourish)
1. **Navigate to Nourish**:
   - Tap **Nourish** tab (sage indicator dot).
   - Tap "Log Food" or use the quick composer.
   - Search for "Rolled Oats". Tap 100g serving.
   - Verify macro breakdown (kcal, protein, carbs, fats) updates immediately.
   - Save entry.
2. **Kitchen & Food Library**:
   - Tap "Kitchen" link.
   - Verify 4 sub-tabs: Foods, Saved, Meals, Recipes.
   - Verify long-press on food row toggles bookmark/saved state.
3. **Pass Criteria**:
   - Daily progress line advances smoothly.
   - No red color unless over daily budget.

---

## 4. Workout Session, Sets & Photo (Forge)
1. **Start Workout**:
   - Tap **Forge** tab (ember indicator dot).
   - Select today's planned session (or tap "+ Custom Workout").
   - Tap "Start Workout".
2. **Log Sets**:
   - On the active exercise, verify the progression suggestion line (e.g. "Try 24 lb today" if reps exceeded).
   - Enter reps and weight using steppers.
   - Tap checkmark to log set.
   - Observe rest timer countdown.
3. **Background Notification Test**:
   - Send app to background with rest timer running.
   - Verify local push notification arrives at zero with gentle vibration.
   - Tap notification to return to active workout.
4. **Finish Workout with Photo**:
   - Tap "Finish Workout".
   - In the finish dialog, take or select a workout selfie photo.
   - Confirm finish.
5. **Pass Criteria**:
   - Session saves to Workout History.
   - Personal records (PRs) update automatically.
   - Photo is stored and referenced in session detail.

---

## 5. Active Session Crash & Kill Resilience
1. Start another workout session and log 1 set.
2. Force quit / kill the app process in background.
3. Re-open the app.
4. **Pass Criteria**:
   - Home shows active workout banner / prompt to resume.
   - Tap resume: session restores with logged sets and elapsed timer intact without data corruption.
   - Discard or complete the test session.

---

## 6. Full Storage Export & Import Round-Trip
1. **Navigate to Hub**:
   - Tap **Hub** tab (5th tab).
   - Tap "Data & Export" section.
   - Tap "Export Data". Verify JSON backup file is created.
2. **Wipe Storage**:
   - Tap "Reset all data" (with destructive confirmation dialog).
   - App returns to pristine first-launch onboarding state.
3. **Import Data**:
   - In Hub / initial state, tap "Import Data".
   - Select the exported JSON backup file.
   - Wait for validation and import completion.
4. **Pass Criteria**:
   - All historical workouts, meals, body measurements, photos, and north star targets restore accurately.
   - Zero console errors or lost keys.

---

## 7. Compass Module Verification
1. **Navigate to Compass**:
   - Tap **Compass** tab (brass indicator dot).
2. **Empty State & Finding Threshold**:
   - If < 3 days logged: Calm empty state with sentence explaining findings unlock after 3 logged days.
   - If ≥ 3 days logged:
     - Headline pace progress toward North Star.
     - "This week" summary numbers (sessions, volume, nutrition adherence).
     - Deterministic finding cards (non-causal phrasing like "tended to", "associated with").
3. **Sub-sections Navigation**:
   - Tap "Body" link: opens independent body measurements and photo timeline.
   - If "Lock photos" biometric setting was enabled in Hub, verify FaceID/Fingerprint prompt appears before photos render.
   - Tap "Share" link: renders clean quiet summary of the week for native sharing.
4. **Pass Criteria**:
   - Strict read-only mode: no edit or input fields inside Compass.
   - 100% on-device deterministic calculation.
