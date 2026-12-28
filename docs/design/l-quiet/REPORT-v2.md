# GymOS v2 implementation checkpoint

Branch: `release/v2`

This checkpoint implements the first working v2 slice from the build spec:

- Compass uses the shared safe-area screen, North Star progress, date-window data, and em-dash empty states.
- Home shows live North Star progress and the weekly activity strip without a visible streak card.
- North Star setup and Supplements use the shared sheet primitive; North Star supports structured lift/custom targets and an optional target date.
- Supplement add flow has a regression test through the shared sheet.
- Workout photo capture previews the selected image before saving.
- Records resolve catalog exercise IDs to readable names.
- Streak reminders, smart streak nudges, reminder-sheet rows, and visible calendar streak stats are removed from the product surface. Legacy storage/calculation APIs remain for compatibility with existing data and tests.

Validation:

- `npm run typecheck` passes.
- `npm run lint` passes with six pre-existing warnings and zero errors.
- Quiet Design System lint passes with zero violations.
- Full Jest integrity suite: 126 suites passed; 1,103 tests passed; 3 skipped.

Remaining v2 work includes the broader Targets/Experiments/Sharing/Season-wrap surfaces from the full spec, plus final visual QA against all reference screens.
