import { Q } from "@/constants/quiet";

export type ShareCardType = "week" | "then-now" | "milestone" | "season";

export type ShareCardInput = {
  type: ShareCardType;
  title: string;
  subtitle?: string;
  accent?: string;
  stats: { label: string; value: string }[];
  bodyLabel?: string;
  bodyDirectionOnly?: string;
  bodyValue?: string;
  exerciseName?: string;
  hideBodyNumbers?: boolean;
  includePhoto?: boolean;
  photoUri?: string | null;
  weightUnit?: "kg" | "lb";
  lengthUnit?: "in" | "cm";
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncate(value: string, maxLen = 36): string {
  if (value.length <= maxLen) return value;
  return `${value.slice(0, maxLen - 1)}…`;
}

/**
 * Pure 1080x1350 SVG card builder for Quiet share cards.
 * Dark, flat, zero gradients, tabular numerals, "GymOS" footer.
 */
export function buildShareCardSvg(input: ShareCardInput): string {
  const accent = input.accent ?? Q.accent.brass;
  const title = escapeXml(truncate(input.title || "GymOS Summary", 34));
  const subtitle = input.subtitle ? escapeXml(truncate(input.subtitle, 48)) : "";
  const bodyLine = input.hideBodyNumbers
    ? input.bodyDirectionOnly
      ? escapeXml(input.bodyDirectionOnly)
      : ""
    : input.bodyValue
      ? escapeXml(input.bodyValue)
      : "";
  const exerciseLine = input.exerciseName
    ? escapeXml(truncate(input.exerciseName, 32))
    : "";

  const statsMarkup = input.stats
    .slice(0, 4)
    .map((s, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = col === 0 ? 84 : 564;
      const y = 620 + row * 210;
      const label = escapeXml(truncate(s.label, 22));
      const value = escapeXml(truncate(s.value, 16));
      return [
        `<rect x="${x}" y="${y}" width="432" height="170" rx="18" fill="${Q.color.surface}" stroke="${Q.color.line}" stroke-width="2" />`,
        `<text x="${x + 32}" y="${y + 56}" fill="${accent}" font-family="sans-serif" font-size="28" font-weight="500">${label}</text>`,
        `<text x="${x + 32}" y="${y + 126}" fill="${Q.color.ink}" font-family="sans-serif" font-size="56" font-weight="600">${value}</text>`,
      ].join("");
    })
    .join("");

  const photoNotice =
    input.includePhoto && input.photoUri
      ? `<text x="84" y="540" fill="${Q.color.mute}" font-family="sans-serif" font-size="26">Photo attached on device</text>`
      : "";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">`,
    `<rect width="1080" height="1350" fill="${Q.color.bg}" />`,
    `<rect x="48" y="48" width="984" height="1254" rx="28" fill="none" stroke="${Q.color.line}" stroke-width="2" />`,
    `<text x="84" y="138" fill="${accent}" font-family="sans-serif" font-size="30" font-weight="600">Compass · ${escapeXml(input.type)}</text>`,
    `<text x="84" y="250" fill="${Q.color.ink}" font-family="sans-serif" font-size="72" font-weight="600">${title}</text>`,
    subtitle
      ? `<text x="84" y="318" fill="${Q.color.mute}" font-family="sans-serif" font-size="34">${subtitle}</text>`
      : "",
    bodyLine
      ? `<text x="84" y="420" fill="${accent}" font-family="sans-serif" font-size="48" font-weight="600">${bodyLine}</text>`
      : "",
    exerciseLine
      ? `<text x="84" y="488" fill="${Q.color.ink}" font-family="sans-serif" font-size="38" font-weight="500">${exerciseLine}</text>`
      : "",
    photoNotice,
    statsMarkup ||
      `<text x="84" y="700" fill="${Q.color.mute}" font-family="sans-serif" font-size="34">No data logged for this period yet.</text>`,
    `<line x1="84" y1="1180" x2="996" y2="1180" stroke="${Q.color.line}" stroke-width="2" />`,
    `<text x="84" y="1244" fill="${Q.color.ink}" font-family="sans-serif" font-size="34" font-weight="600">GymOS</text>`,
    `<text x="996" y="1244" text-anchor="end" fill="${Q.color.mute}" font-family="sans-serif" font-size="26">Private · Local only</text>`,
    `</svg>`,
  ].join("");
}

/** Plain-text fallback sharing summary (never contains hidden body numbers). */
export function buildSharePlainText(input: ShareCardInput): string {
  const lines = [`GymOS · ${input.title}`];
  if (input.subtitle) lines.push(input.subtitle);
  if (input.hideBodyNumbers && input.bodyDirectionOnly) {
    lines.push(input.bodyDirectionOnly);
  } else if (!input.hideBodyNumbers && input.bodyValue) {
    lines.push(input.bodyValue);
  }
  for (const s of input.stats) {
    lines.push(`${s.label}: ${s.value}`);
  }
  lines.push("Private · Local only");
  return lines.join("\n");
}
