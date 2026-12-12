#!/usr/bin/env node
// Counts the repository's files by extension and prints a Markdown table.
// Usage: node report.mjs [dir]   (defaults to the current directory)
import { readdirSync } from 'node:fs';
import { extname, join } from 'node:path';

const SKIP = new Set(['.git', 'node_modules', 'dist', 'build', '.venv', 'vendor']);

export function countByExtension(dir) {
  const counts = new Map();
  const visit = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      if (e.isDirectory()) visit(join(d, e.name));
      else if (e.isFile()) {
        const ext = extname(e.name) || '(none)';
        counts.set(ext, (counts.get(ext) ?? 0) + 1);
      }
    }
  };
  visit(dir);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function table(rows) {
  return ['| Extension | Files |', '|---|---|', ...rows.map(([ext, n]) => `| ${ext} | ${n} |`)].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(table(countByExtension(process.argv[2] ?? process.cwd())));
}
