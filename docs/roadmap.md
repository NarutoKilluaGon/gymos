# GymOS Product Roadmap

Planned directions captured after the Forge & Nourish UX pass. Items are ordered by theme, not release commitment.

## 1. Dated phases and targets (Forge & Nourish separately)

- **Nourish phases:** Deficit, maintenance, and bulk blocks with an explicit `startDate`, optional `endDate`, calorie/macro targets, and weekly weight-change goal. Keep phase history visible so past days are interpreted against the target that was active then.
- **Forge blocks:** Training blocks with a `startDate`, `endDate`, and primary focus (e.g., chest specialization, strength, hypertrophy, deload). Link custom plans to the active block so progress reviews stay anchored to the user's actual goal.
- Keep Forge and Nourish phases **independent** — a user may run a chest-focused block while maintaining or lean-bulking.

## 2. Compass & stats (no ML required initially)

Compass is currently the least finished surface. It does **not** need machine learning to become genuinely useful. Start with transparent, deterministic, offline-first aggregations:

- **Training progress:** Estimated 1RM and working-set volume trends per exercise and muscle group (warm-ups excluded), plus planned vs completed adherence.
- **Session context:** Compare like-for-like sessions over rolling multi-week windows rather than grading a single workout in Forge. Support optional session tags (e.g., `normal`, `deload`, `off-day`) so planned light sessions are not flagged as regressions.
- **Nutrition & weight:** 7-day rolling bodyweight average vs weekly goal rate, average logged intake on complete days (excluding partial days from averages), and protein adherence.
- **Data quality flags:** Show clearly when a trend has too few logged days or relies on estimated values.

Only consider statistical forecasting or ML later if deterministic trends hit clear limits on real longitudinal data.

## 3. Research-backed Learn section / articles

- Short, readable articles covering foundational nutrition and evidence-based resistance training (energy balance, protein targets, progressive overload, volume, recovery, deloads).
- Attach source citations/links for factual claims and clearly distinguish established evidence from practical heuristics.
- Keep articles lightweight, offline-readable, and free of hype or medical advice.

## 4. Notes & journal overhaul

- Rethink the daily notes/journal experience so training reflections, soreness/energy, and nutrition context are easy to write, search, and browse over time without cluttering quick logging flows.

## 5. Account / onboarding & data collection flow

- Design a clear onboarding (and optional login/account flow if cloud sync is ever added) that collects only the inputs needed to initialize targets and plans (units, height, weight, age/activity context, goals, dietary restrictions).
- Preserve local-first usage and explicit consent before any server sync or third-party AI request.

## 6. Dedicated places for water and sleep

- Give water and sleep their own focused tracking surfaces rather than burying them inside nutrition or summary cards.
- Surface concise daily rollups on Home and trend views inside Compass.

## 7. Home dashboard refinement

- Improve Home so it surfaces the user's most relevant daily actions, active Forge/Nourish phase context, and quick links to water, sleep, and logging without competing with the diary or workout session screens.

## Deferred until core flows pass real-device testing

- Optional single-exercise focus mode in Forge
- New reward/gamification systems
- Broad backend/cloud-sync expansion
