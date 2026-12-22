# Forge and Nourish UX implementation

22 December 2026. Branch: `codex/forge-nourish-ux`. Based on `ae20563`.

## What changed

| Before | Now | Why |
| --- | --- | --- |
| “Custom” in a food name could count as exercise evidence. | Generic custom-category aliases are excluded; explicit cardio still works. | Food stays in the food flow. |
| A portion label could change without changing nutrients. | Measured edits update the portion multiplier; saving waits until edits are finished or cancelled. | Quantity and nutrition agree, including micronutrients. |
| The large calorie number changed meaning after the first log. | It always means calories logged, with target and day completeness shown separately. | Easier to understand without implying an incomplete day is a complete record. |
| The logging dock competed with recent foods and extra actions. | A smaller dock keeps typed review, usual foods and manual entry nearby; extra actions scroll. | More room for the diary and keyboard. |
| Saved foods required repeated individual selection. | Usual foods supports search, multi-select, portions, pin and hide, followed by one review. | Less repeated work; estimates retain their source. |
| Copying yesterday used a coarse confirmation. | Select meals/items, change portions and destination, exclude likely duplicates by default, retry safely and undo the created entries. | More control before writing data. |
| Set options depended on a hidden gesture. | Tapping a set badge opens its options; long-press remains supported. | Warm-up, failure and removal actions are discoverable. |
| Small fields and repeated padding cramped workout rows. | Larger controls, clearer boundaries, reduced nested spacing and a full “Previous” label. | Better readability and narrow-screen fit. |
| Generic finish text and fixed progression wording could mislead. | “Finish workout”, explicit rest text and neutral planned-load feedback. | Clearer actions without inventing equipment increments. |

Shared sheets have a consistent maximum width. Sheet, rest and completion animations respect reduced-motion settings. The existing Quiet palette and typography remain.

## Validation

- Full run: 141 suites passed; the remaining suite was blocked by sandbox permission to launch its lint child process. That unchanged suite passed when rerun with the required permission. Combined result: 142 suites, 1,217 passing tests, 3 skipped.
- TypeScript, source lint and Quiet design-system lint checked separately.
- New regression coverage includes quantity scaling and precision, invalid input, duplicate-copy defaults, copy failure/retry and rapid taps, invalid dates, multi-food review and failed preference saving.
- Browser checks on the isolated port 8083 preview: manual food entry, usual-food selection, 100 g to 200 g edit, save and refresh persistence; Forge at 320 px width; visible set menu, warm-up flag and rest display.
- Browser checks are not a substitute for a physical-phone pass.

## Still needs the agreed user test

1. Log a full workout and a mixed food/cardio message without instructions.
2. Check keyboard overlap, thumb reach and text scaling on a phone.
3. Check rest notifications while the phone is locked/backgrounded in a development build.
4. Try copying meals, excluding a duplicate and undoing the result.
5. Compare logging time and mistakes with the previous layout.

The optional one-exercise focus layout remains deferred until testing shows the table is a problem. These changes do not establish that the product is flawless or that the new layout is faster for users.
