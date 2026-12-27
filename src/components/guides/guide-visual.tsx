import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg";

import { Q } from "@/constants/quiet";
import type { GuideCategory } from "@/data/guides";

export function categoryAccent(category: GuideCategory): string {
  switch (category) {
    case "training":
      return Q.accent.ember;
    case "nutrition":
      return Q.accent.sage;
    case "recovery":
      return Q.accent.orchid;
    case "tracking":
      return Q.accent.brass;
  }
}

/**
 * Minimalist custom SVG vector diagrams for each offline Guide brief.
 * Uses strictly L · Quiet palette tokens — zero emojis, zero raw hex literals.
 */
export function GuideVisual({
  guideId,
  category,
  height = 112,
}: {
  guideId: string;
  category: GuideCategory;
  height?: number;
}) {
  const accent = categoryAccent(category);
  const ink = Q.color.ink;
  const mute = Q.color.mute;
  const line = Q.color.lineStrong;

  return (
    <View style={[styles.wrap, { height }]}>
      <Svg width="100%" height={height} viewBox="0 0 320 112">
        {guideId === "progressive-overload" ? (
          <>
            <Line x1="28" y1="88" x2="296" y2="88" stroke={line} strokeWidth="1" />
            <Path
              d="M36 80 L84 80 L84 68 L136 68 L136 56 L188 56 L188 44 L240 44 L240 30 L290 30"
              fill="none"
              stroke={accent}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {[
              [84, 68],
              [136, 56],
              [188, 44],
              [240, 30],
            ].map(([cx, cy], idx) => (
              <Circle key={idx} cx={cx} cy={cy} r="4" fill={ink} />
            ))}
            <SvgText x="36" y="102" fill={mute} fontSize="10">W1</SvgText>
            <SvgText x="136" y="102" fill={mute} fontSize="10">W3</SvgText>
            <SvgText x="236" y="102" fill={mute} fontSize="10">W5</SvgText>
            <SvgText x="250" y="22" fill={ink} fontSize="10">+1 rep / +load</SvgText>
          </>
        ) : guideId === "rir-and-failure" ? (
          <>
            <Rect x="28" y="38" width="264" height="24" rx="12" fill="none" stroke={line} strokeWidth="1.5" />
            <Rect x="32" y="42" width="52" height="16" rx="8" fill={Q.accent.red} opacity={0.8} />
            <Rect x="88" y="42" width="110" height="16" rx="8" fill={accent} />
            <Rect x="202" y="42" width="86" height="16" rx="8" fill={line} opacity={0.5} />
            <SvgText x="34" y="80" fill={Q.accent.red} fontSize="10">RIR 0 (Fail)</SvgText>
            <SvgText x="108" y="80" fill={ink} fontSize="10">RIR 1–2 (Sweet spot)</SvgText>
            <SvgText x="228" y="80" fill={mute} fontSize="10">RIR 3+</SvgText>
            <SvgText x="28" y="24" fill={mute} fontSize="10">Reps left in the tank</SvgText>
          </>
        ) : guideId === "protein-targets" ? (
          <>
            <Line x1="28" y1="36" x2="292" y2="36" stroke={accent} strokeWidth="1.5" strokeDasharray="4 4" />
            <SvgText x="208" y="28" fill={accent} fontSize="10">1.6–2.2 g / kg</SvgText>
            {[
              { x: 42, h: 44, label: "Breakfast" },
              { x: 108, h: 52, label: "Lunch" },
              { x: 174, h: 40, label: "Snack" },
              { x: 240, h: 54, label: "Dinner" },
            ].map((bar) => (
              <React.Fragment key={bar.label}>
                <Rect x={bar.x} y={88 - bar.h} width="38" height={bar.h} rx="6" fill={accent} opacity={0.85} />
                <SvgText x={bar.x} y="102" fill={mute} fontSize="9">{bar.label}</SvgText>
              </React.Fragment>
            ))}
            <Line x1="28" y1="88" x2="292" y2="88" stroke={line} strokeWidth="1" />
          </>
        ) : guideId === "atwater-449" ? (
          <>
            <Rect x="28" y="34" width="66" height="32" rx="8" fill={accent} />
            <Rect x="102" y="34" width="66" height="32" rx="8" fill={Q.accent.cyan} opacity={0.8} />
            <Rect x="176" y="34" width="116" height="32" rx="8" fill={Q.accent.brass} opacity={0.9} />
            <SvgText x="43" y="54" fill={Q.color.bg} fontSize="11" fontWeight="600">P · 4</SvgText>
            <SvgText x="117" y="54" fill={Q.color.bg} fontSize="11" fontWeight="600">C · 4</SvgText>
            <SvgText x="218" y="54" fill={Q.color.bg} fontSize="11" fontWeight="600">F · 9 kcal/g</SvgText>
            <SvgText x="28" y="88" fill={mute} fontSize="10">Fat holds more than 2x the energy per gram of protein or carbs</SvgText>
          </>
        ) : guideId === "adaptive-tdee" ? (
          <>
            <Line x1="28" y1="88" x2="296" y2="88" stroke={line} strokeWidth="1" />
            {[
              [42, 68], [68, 52], [94, 70], [120, 56], [146, 48],
              [172, 60], [198, 44], [224, 52], [250, 38], [276, 42],
            ].map(([cx, cy], idx) => (
              <Circle key={idx} cx={cx} cy={cy} r="3" fill={mute} opacity={0.65} />
            ))}
            <Path
              d="M42 64 C94 60, 146 56, 198 48 C236 42, 260 40, 276 38"
              fill="none"
              stroke={accent}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <SvgText x="28" y="22" fill={ink} fontSize="10">Smoothed trend (EMA) vs noisy scale weigh-ins</SvgText>
            <SvgText x="28" y="102" fill={mute} fontSize="10">Day 1</SvgText>
            <SvgText x="140" y="102" fill={mute} fontSize="10">Day 14 (Unlocks)</SvgText>
            <SvgText x="256" y="102" fill={mute} fontSize="10">Day 28</SvgText>
          </>
        ) : guideId === "sleep-and-recovery" ? (
          <>
            <Line x1="28" y1="86" x2="292" y2="86" stroke={line} strokeWidth="1" />
            <Rect x="64" y="54" width="64" height="32" rx="8" fill={accent} opacity={0.4} />
            <Rect x="192" y="26" width="64" height="60" rx="8" fill={accent} />
            <SvgText x="66" y="46" fill={mute} fontSize="10">&lt; 6.5h sleep</SvgText>
            <SvgText x="196" y="18" fill={ink} fontSize="10">7.5h+ sleep</SvgText>
            <SvgText x="62" y="102" fill={mute} fontSize="10">Lower output</SvgText>
            <SvgText x="188" y="102" fill={ink} fontSize="10">Peak volume</SvgText>
          </>
        ) : guideId === "deloads" ? (
          <>
            <Line x1="28" y1="86" x2="296" y2="86" stroke={line} strokeWidth="1" />
            <Path
              d="M36 72 L78 58 L120 46 L162 34 L204 28 L228 70 L282 24"
              fill="none"
              stroke={accent}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Circle cx="228" cy="70" r="5" fill={ink} />
            <SvgText x="200" y="99" fill={ink} fontSize="10">Deload week</SvgText>
            <SvgText x="36" y="100" fill={mute} fontSize="10">Build (6–10w)</SvgText>
          </>
        ) : (
          <>
            <Line x1="28" y1="86" x2="296" y2="86" stroke={line} strokeWidth="1" />
            <Rect x="36" y="34" width="38" height="52" rx="8" fill={line} opacity={0.45} />
            <Rect x="36" y="68" width="38" height="18" rx="6" fill={Q.accent.cyan} opacity={0.5} />
            <Rect x="108" y="34" width="38" height="52" rx="8" fill={line} opacity={0.45} />
            <Rect x="108" y="42" width="38" height="44" rx="6" fill={Q.accent.cyan} />
            <Path
              d="M180 76 L218 54 L256 42 L290 36"
              fill="none"
              stroke={Q.accent.cyan}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <SvgText x="36" y="100" fill={mute} fontSize="9">Low</SvgText>
            <SvgText x="104" y="100" fill={ink} fontSize="9">Hydrated</SvgText>
            <SvgText x="180" y="24" fill={ink} fontSize="10">Steady work capacity</SvgText>
          </>
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: "100%",
    backgroundColor: Q.color.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Q.color.line,
    overflow: "hidden",
    justifyContent: "center",
  },
});
