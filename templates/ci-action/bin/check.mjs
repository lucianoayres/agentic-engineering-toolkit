#!/usr/bin/env node
// Fails when any file under a directory is longer than --max-lines. Writes a summary
// to the GitHub job summary when it runs in Actions. Also runs locally.
// Usage: node check.mjs [dir] [--max-lines N]
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';

const SKIP = new Set(['.git', 'node_modules', 'dist', 'build', 'vendor']);

export function longFiles(dir, maxLines) {
  const out = [];
  const visit = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) visit(p);
      else if (e.isFile()) {
        const lines = readFileSync(p, 'utf8').split('\n').length;
        if (lines > maxLines) out.push({ file: relative(dir, p), lines });
      }
    }
  };
  visit(dir);
  return out.sort((a, b) => b.lines - a.lines);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'max-lines': { type: 'string' } } });
  const max = Number(values['max-lines'] ?? 1000);
  const found = longFiles(positionals[0] ?? '.', max);
  const text = found.length
    ? [`${found.length} file(s) over ${max} lines:`, '', ...found.map((f) => `- ${f.file} (${f.lines} lines)`)].join('\n')
    : `No files over ${max} lines.`;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  process.exit(found.length ? 1 : 0);
}
