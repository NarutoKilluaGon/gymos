import { splitDescriptionSegments } from "@/services/meal-description-parsing";
import { estimateCardio, looksLikeCardio, type CardioEstimate } from "@/services/nourish/cardio";

export type MixedInputClassification = {
  kind: "empty" | "food" | "cardio" | "mixed";
  foodSegments: string[];
  cardioSegments: string[];
};

/**
 * Two-lane natural-language classifier for Nourish quick input.
 * Splits a sentence into food vs cardio segments so mixed input like
 * "100g chicken, 30 min walk" never silently drops the food entry.
 */
export function classifyMixedInput(text: string): MixedInputClassification {
  const segments = splitDescriptionSegments(text);
  if (segments.length === 0) {
    return { kind: "empty", foodSegments: [], cardioSegments: [] };
  }

  const foodSegments: string[] = [];
  const cardioSegments: string[] = [];

  for (const segment of segments) {
    if (looksLikeCardio(segment)) {
      cardioSegments.push(segment);
    } else {
      foodSegments.push(segment);
    }
  }

  if (foodSegments.length > 0 && cardioSegments.length > 0) {
    return { kind: "mixed", foodSegments, cardioSegments };
  }
  if (cardioSegments.length > 0) {
    return { kind: "cardio", foodSegments: [], cardioSegments };
  }
  return { kind: "food", foodSegments, cardioSegments: [] };
}

/**
 * Estimate multiple cardio activities in one input
 * (e.g. "10 min cycling + 20 min walk").
 */
export function estimateCardioSegments(
  text: string,
  weightKg: number,
): CardioEstimate[] {
  const segments = splitDescriptionSegments(text);
  const results: CardioEstimate[] = [];

  for (const seg of segments) {
    const est = estimateCardio(seg, weightKg);
    if (est) results.push(est);
  }

  return results;
}
