#!/usr/bin/env node
// Runs every case in ../cases through a command (input on stdin, answer on stdout)
// and checks the answer. Prints a Markdown table; exits 1 if any case fails.
// Usage: node run.mjs --cmd "<command>" [--cases <dir>] [--timeout <seconds>]
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

export function loadCases(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
}

export function grade(output, expect = {}) {
  const text = output.toLowerCase();
  const missing = (expect.contains ?? []).filter((s) => !text.includes(s.toLowerCase()));
  const forbidden = (expect.not_contains ?? []).filter((s) => text.includes(s.toLowerCase()));
  const problems = [...missing.map((s) => `missing "${s}"`), ...forbidden.map((s) => `contains "${s}"`)];
  return { pass: problems.length === 0, problems };
}

export function runCases(cmd, cases, timeoutSeconds = 120) {
  return cases.map((c) => {
    const r = spawnSync('sh', ['-c', cmd], { input: c.input, encoding: 'utf8', timeout: timeoutSeconds * 1000 });
    // A command may exit without reading its input (EPIPE): its exit status and output still count.
    const error = r.error?.code === 'EPIPE' && r.status !== null ? undefined : r.error;
    if (error || r.status !== 0) return { id: c.id, pass: false, problems: [`command failed: ${error?.message ?? `exit ${r.status}`}`] };
    return { id: c.id, ...grade(r.stdout, c.expect) };
  });
}

export function report(results) {
  const passed = results.filter((r) => r.pass).length;
  const rows = results.map((r) => `| ${r.id} | ${r.pass ? 'pass' : 'FAIL'} | ${r.problems.join('; ')} |`);
  return [`${passed}/${results.length} cases passed.`, '', '| Case | Result | Problems |', '|---|---|---|', ...rows].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { cmd: { type: 'string' }, cases: { type: 'string' }, timeout: { type: 'string' } } });
  if (!values.cmd) {
    console.error('Usage: node run.mjs --cmd "<command>" [--cases <dir>] [--timeout <seconds>]');
    process.exit(2);
  }
  const results = runCases(values.cmd, loadCases(values.cases ?? new URL('../cases', import.meta.url).pathname), Number(values.timeout ?? 120));
  console.log(report(results));
  process.exit(results.every((r) => r.pass) ? 0 : 1);
}
