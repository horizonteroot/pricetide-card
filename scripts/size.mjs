// Size budgets (min+gzip) and chunk isolation checks.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const CORE = 'pricetide-card.js';
const BUDGET = { core: 20 * 1024, chunk: 15 * 1024 };
let failed = false;
const rows = [];

for (const file of readdirSync('dist').sort()) {
  if (!file.endsWith('.js')) continue;
  const src = readFileSync(`dist/${file}`);
  const gz = gzipSync(src, { level: 9 }).length;
  const isCore = file === CORE;
  const budget = isCore ? BUDGET.core : BUDGET.chunk;
  const problems = [];
  if (gz > budget) problems.push('over budget');
  if (!isCore) {
    const text = src.toString();
    if (text.includes(CORE)) problems.push('references the core file');
    // Static import/export-from statements (dynamic import() is fine).
    if (
      /(^|[;}\n])\s*import\s*(["'{*]|[\w$]+\s*(,|from\b))/.test(text) ||
      /\bexport\s*[{*][^;]*\bfrom\s*["']/.test(text)
    )
      problems.push('has a static import');
  }
  if (problems.length) failed = true;
  rows.push(
    `${problems.length ? 'FAIL' : 'ok  '} ${file.padEnd(24)} ${String(src.length).padStart(7)} B min  ${(gz / 1024).toFixed(2).padStart(6)} KB gzip  (budget ${budget / 1024} KB)${problems.length ? '  <- ' + problems.join(', ') : ''}`,
  );
}

console.log(rows.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Bundle sizes\n\n\`\`\`\n${rows.join('\n')}\n\`\`\`\n`,
  );
}
if (failed) process.exit(1);
