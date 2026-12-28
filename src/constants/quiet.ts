import type { TextStyle } from "react-native";

/**
 * L · Quiet Design System Tokens
 *
 * Single source of truth for palette, typography, spacing, radii, hairlines,
 * and module accents across GymOS.
 */

export const Q = {
  color: {
    bg: "#141311",
    ink: "#F2EEE6",
    mute: "#8F8A80",
    line: "#2B2924",
    lineStrong: "#3A3731",
    surface: "#1B1A17",
    surface2: "#23211D",
    card: "#141311",
    scrim: "rgba(0, 0, 0, 0.6)",
    nightSky: ["#171a4a", "#241552", "#3a1b5e"] as const,
    starTail: ["rgba(255, 255, 255, 0)", "#FFFFFF"] as const,
    starGold: "#f2c46d",
    highlightGold: "rgba(217, 164, 65, 0.4)",
    highlightGoldBg: "rgba(217, 164, 65, 0.08)",
    warmGoldBg: "rgba(217, 164, 65, 0.15)",
    failureRedBg: "rgba(209, 96, 74, 0.15)",
  },

  accent: {
    brass: "#C9A25A", // Home, Hub, Compass, badges
    ember: "#F0A04B", // Forge / Workouts, active workout CTA, timer, set pills
    sage: "#8CC5A2", // Nourish / Nutrition, logged meals, calorie progress
    periwinkle: "#93A9F2", // Move / Steps & Cardio, fat
    orchid: "#B79AE8", // Sleep
    cyan: "#6CC4D8", // Water
    sand: "#D9B86C", // Carbs & Supplements
    rose: "#E58F9C", // Journal & Mood
    red: "#E5534B", // Over budget only (never inside Compass)
  },

  /** Precomputed solid flat tint panels (~11% accent over bg #141311). */
  tint: {
    brass: "#2A241A",
    ember: "#2C2317",
    sage: "#212721",
    periwinkle: "#22242A",
    orchid: "#262229",
    cyan: "#1E2627",
    sand: "#2A251B",
    rose: "#2B2120",
  },

  /** Precomputed solid track colors (~20% accent over bg #141311). */
  track: {
    brass: "#38301F",
    ember: "#402F1C",
    sage: "#2C362E",
    periwinkle: "#2D313E",
    orchid: "#342E3C",
    cyan: "#253639",
    sand: "#3B3423",
    rose: "#3E2C2D",
  },

  font: {
    displayRegular: "FunnelDisplay-Regular",
    displayMedium: "FunnelDisplay-Medium",
    displaySemiBold: "FunnelDisplay-SemiBold",
    sansRegular: "FunnelSans-Regular",
    sansMedium: "FunnelSans-Medium",
    sansSemiBold: "FunnelSans-SemiBold",
  },

  type: {
    display: {
      fontSize: 32,
      lineHeight: 36,
      fontWeight: "500" as const,
      fontFamily: "FunnelDisplay-Medium",
      letterSpacing: -0.5,
    },
    titleLarge: {
      fontSize: 22,
      lineHeight: 26,
      fontWeight: "500" as const,
      fontFamily: "FunnelDisplay-Medium",
      letterSpacing: -0.3,
    },
    title: {
      fontSize: 18,
      lineHeight: 22,
      fontWeight: "500" as const,
      fontFamily: "FunnelDisplay-Medium",
      letterSpacing: -0.2,
    },
    bodyLarge: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: "400" as const,
      fontFamily: "FunnelSans-Regular",
      letterSpacing: 0,
    },
    body: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: "400" as const,
      fontFamily: "FunnelSans-Regular",
      letterSpacing: 0,
    },
    bodyMedium: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: "500" as const,
      fontFamily: "FunnelSans-Medium",
      letterSpacing: 0,
    },
    caption: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: "400" as const,
      fontFamily: "FunnelSans-Regular",
      letterSpacing: 0.1,
    },
    captionMedium: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: "500" as const,
      fontFamily: "FunnelSans-Medium",
      letterSpacing: 0.1,
    },
    micro: {
      fontSize: 10,
      lineHeight: 13,
      fontWeight: "500" as const,
      fontFamily: "FunnelSans-Medium",
      letterSpacing: 0.2,
    },
    numDisplay: {
      fontSize: 38,
      lineHeight: 42,
      fontWeight: "600" as const,
      fontFamily: "FunnelDisplay-SemiBold",
      letterSpacing: -1,
      fontVariant: ["tabular-nums"] as TextStyle["fontVariant"],
    },
    numLarge: {
      fontSize: 26,
      lineHeight: 30,
      fontWeight: "600" as const,
      fontFamily: "FunnelDisplay-SemiBold",
      letterSpacing: -0.5,
      fontVariant: ["tabular-nums"] as TextStyle["fontVariant"],
    },
    numMedium: {
      fontSize: 18,
      lineHeight: 22,
      fontWeight: "600" as const,
      fontFamily: "FunnelDisplay-SemiBold",
      letterSpacing: -0.2,
      fontVariant: ["tabular-nums"] as TextStyle["fontVariant"],
    },
    numSmall: {
      fontSize: 13,
      lineHeight: 16,
      fontWeight: "600" as const,
      fontFamily: "FunnelDisplay-SemiBold",
      letterSpacing: 0,
      fontVariant: ["tabular-nums"] as TextStyle["fontVariant"],
    },
  },

  space: {
    0: 0,
    1: 4,
    2: 8,
    3: 12,
    4: 16,
    5: 20,
    6: 24,
    7: 28,
    8: 32,
    10: 40,
    12: 48,
    16: 64,
  },

  radius: {
    none: 0,
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16,
    full: 9999,
  },

  line: {
    hair: 1,
    regular: 1.5,
    strong: 2,
  },

  surface: {
    bg: "#141311",
    card: "#141311",
    surface: "#1B1A17",
    surface2: "#23211D",
  },

  elevation: {
    none: {
      shadowColor: "transparent",
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
  },
} as const;

export type QuietTokens = typeof Q;

/** 1px outline colour for accent-owned controls (accent at ~40% alpha). */
export function accentOutline(color: string): string {
  return `${color}66`;
}

/** Generates an rgba string for a given hex color and opacity */
export function alpha(color: string, opacity: number): string {
  if (color.startsWith("#")) {
    const hex = color.slice(1);
    const r = parseInt(hex.length === 3 ? hex[0] + hex[0] : hex.slice(0, 2), 16);
    const g = parseInt(hex.length === 3 ? hex[1] + hex[1] : hex.slice(2, 4), 16);
    const b = parseInt(hex.length === 3 ? hex[2] + hex[2] : hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }
  return color;
}
