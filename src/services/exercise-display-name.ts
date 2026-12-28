import { buildCatalog } from "@/services/forge/catalog";

const names = new Map(buildCatalog().map((exercise) => [exercise.id, exercise.name]));
names.set("bp", "Bench Press");

export function exerciseDisplayName(id: string, savedName?: string): string {
  const known = names.get(id);
  if (known) return known;
  const candidate = savedName?.trim();
  if (candidate && candidate !== id && !candidate.startsWith("lib-")) return candidate;
  return id.replace(/^lib-/, "").replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase()) || "Exercise";
}
