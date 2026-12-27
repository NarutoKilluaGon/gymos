#!/usr/bin/env node

/**
 * scripts/lint-quiet.js
 *
 * Enforces L · Quiet Design System invariants:
 * 1. Zero hex/rgba color literals outside src/constants/quiet.ts.
 * 2. Zero textTransform: "uppercase".
 * 3. Zero string literal fontFamily declarations (must use Q.font.* or Font.*).
 * 4. Module color boundaries:
 *    - No ember in src/components/nutrition/**
 *    - No sage in src/components/workouts/**
 */

const fs = require('fs');
const path = require('path');

const ROOT_SRC = path.resolve(__dirname, '../src');
let errors = [];

function walkDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      walkDir(fullPath);
    } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
      if (entry.name.endsWith('.test.ts') || entry.name.endsWith('.test.tsx')) continue;
      lintFile(fullPath);
    }
  }
}

function lintFile(filePath) {
  const relPath = path.relative(path.resolve(__dirname, '..'), filePath);
  const isQuietConstants = relPath.replace(/\\/g, '/').includes('src/constants/quiet.ts');
  const isNutrition = relPath.replace(/\\/g, '/').includes('src/components/nutrition/');
  const isWorkouts = relPath.replace(/\\/g, '/').includes('src/components/workouts/');

  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const trimmed = line.trim();

    // Skip comment-only lines
    if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
      return;
    }

    // 1. Color literals check (outside quiet.ts)
    if (!isQuietConstants) {
      if (/#[0-9a-fA-F]{3,8}\b/.test(line)) {
        errors.push(`${relPath}:${lineNum} - Hardcoded hex color literal found: "${trimmed}"`);
      }
      if (/rgba?\s*\(/.test(line)) {
        errors.push(`${relPath}:${lineNum} - Hardcoded rgba/rgb literal found: "${trimmed}"`);
      }
      // 3. String literal fontFamily check
      if (/fontFamily\s*:\s*["'][^"']+["']/.test(line)) {
        errors.push(`${relPath}:${lineNum} - Hardcoded fontFamily string literal found: "${trimmed}"`);
      }
    }

    // 2. Uppercase transform check
    if (/textTransform\s*:\s*["']uppercase["']/.test(line)) {
      errors.push(`${relPath}:${lineNum} - Disallowed textTransform: "uppercase" found: "${trimmed}"`);
    }

    // 4. Module boundary checks
    if (isNutrition) {
      if (/\.ember\b|['"]ember['"]/.test(line)) {
        errors.push(`${relPath}:${lineNum} - Disallowed 'ember' token inside nutrition module: "${trimmed}"`);
      }
    }
    if (isWorkouts) {
      if (/\.sage\b|['"]sage['"]/.test(line)) {
        errors.push(`${relPath}:${lineNum} - Disallowed 'sage' token inside workouts module: "${trimmed}"`);
      }
    }
  });
}

walkDir(ROOT_SRC);

if (errors.length > 0) {
  console.error(`\n❌ Quiet Design System lint failed with ${errors.length} violation(s):\n`);
  errors.forEach(err => console.error(`  ${err}`));
  console.error('\nFix the above violations to satisfy Master Prompt 3 design gates.\n');
  process.exit(1);
} else {
  console.log('✔ Quiet Design System lint passed: 0 violations found.');
  process.exit(0);
}
