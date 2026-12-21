import { Q, alpha } from "./quiet";

/**
 * Nourish palette: L · Quiet tokens with sage accent.
 */
export const N = {
  bg: Q.color.bg,
  card: Q.color.card,
  card2: Q.color.surface2,
  line: Q.color.line,
  ink: Q.color.ink,
  mute: Q.color.mute,
  dim: Q.color.mute,
  acc: Q.accent.sage,
  accInk: Q.color.bg,
  gold: Q.accent.brass,
  // One accent, three strengths: carbs and fat used to be grey
  // (`mute` / `lineStrong`), which made two of three macro bars disappear
  // into the background. Sage alphas keep them distinct and readable.
  protein: Q.accent.sage,
  carbs: alpha(Q.accent.sage, 0.62),
  fat: alpha(Q.accent.sage, 0.38),
  ok: Q.accent.sage,
  warn: Q.color.mute,
  bad: Q.accent.red,
  dockBg: Q.color.surface,
  scrim: Q.color.scrim,
  accent: Q.accent.sage,
} as const;

export const NRadius = {
  card: Q.radius.none,
  control: Q.radius.sm,
  pill: Q.radius.full,
} as const;

export const NSerif = Q.font.displayMedium;
