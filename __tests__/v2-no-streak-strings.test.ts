/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs") as {
  readdirSync: (dir: string, opts: { withFileTypes: true }) => { name: string; isDirectory: () => boolean }[];
  readFileSync: (file: string, encoding: string) => string;
};
const path = require("path") as {
  resolve: (...parts: string[]) => string;
  join: (...parts: string[]) => string;
  relative: (from: string, to: string) => string;
};
declare const __dirname: string;

const SRC_ROOT = path.resolve(__dirname, "../src");

/**
 * Only these files may mention "streak", strictly for backwards compatibility
 * with stored reminder preferences and cancelling legacy scheduled notifications.
 */
const ALLOWED_FILES = new Set([
  "src/storage/repositories/reminders.ts",
  "src/services/notifications.ts",
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("v2 streak removal gate", () => {
  it("has zero user-facing or active logic references to streak outside legacy compat files", () => {
    const hits: string[] = [];
    for (const file of walk(SRC_ROOT)) {
      const rel = path.relative(path.resolve(__dirname, ".."), file).replace(/\\/g, "/");
      if (ALLOWED_FILES.has(rel)) continue;
      const lines = fs.readFileSync(file, "utf8").split("\n");
      lines.forEach((line: string, idx: number) => {
        const trimmed = line.trim();
        if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) return;
        if (/streak/i.test(line)) {
          hits.push(`${rel}:${idx + 1}: ${trimmed}`);
        }
      });
    }
    expect(hits).toEqual([]);
  });
});
