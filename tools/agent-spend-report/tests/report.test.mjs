import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { analyze, classify, formatTokens, loadClaude, loadCodex, parseAmount, repoOf, report } from '../skills/agent-spend-report/scripts/report.mjs';

const SCRIPT = new URL('../skills/agent-spend-report/scripts/report.mjs', import.meta.url).pathname;
const FIX = new URL('./fixtures/', import.meta.url).pathname;
const CLAUDE = join(FIX, 'claude/projects');
const CODEX = join(FIX, 'codex/sessions');
const NOW = Date.parse('2026-12-13T12:00:00Z');
const opts = (o = {}) => ({ claudeDir: CLAUDE, codexDir: CODEX, now: NOW, days: 30, ...o });

test('SKILL.md has a name matching the tool and a description that says when to use it', () => {
  const md = readFileSync(new URL('../skills/agent-spend-report/SKILL.md', import.meta.url), 'utf8');
  assert.match(md, /^---\nname: agent-spend-report\n/);
  assert.match(md, /Use when/);
});

test('reads Claude Code logs: one count per API response, subagents join their session, prompts skip meta lines', () => {
  const { records, sessions } = loadClaude(CLAUDE);
  const a = records.filter((r) => r.session === 'claude-code:aaaa1111');
  assert.equal(a.length, 3, 'msg_1 is logged twice and counted once; the <synthetic> zero entry is dropped');
  assert.deepEqual(a.map((r) => r.model).sort(), ['claude-haiku-test', 'claude-sonnet-test', 'claude-sonnet-test']);
  assert.equal(a.reduce((s, r) => s + r.input + r.cacheWrite + r.cacheRead + r.output, 0), 23715);
  const s = sessions.get('claude-code:aaaa1111');
  assert.equal(s.prompt, 'Fix the failing checkout test in cart.spec.ts', 'not /clear, the caveat or the subagent prompt');
  assert.equal(s.cwd, '/work/shop-api');
  assert.equal(sessions.get('claude-code:bbbb2222').prompt, 'Add a dark mode toggle to the settings page', 'a broken line is skipped');
});

test('reads Codex logs: cumulative counts become deltas, cached input is split out', () => {
  const { records, sessions } = loadCodex(CODEX);
  assert.equal(records.length, 2, 'the repeated token_count adds nothing');
  assert.deepEqual(records.map((r) => [r.input, r.cacheRead, r.output]), [[4000, 8000, 500], [2000, 16000, 1000]]);
  assert.equal(records[0].model, 'gpt-test-codex');
  const s = sessions.get('codex:dddd4444');
  assert.equal(s.prompt, 'Refactor the retry logic into its own module');
  assert.equal(s.repo, 'payments-service', 'from the session\'s git remote');
});

test('classifies a session by its first prompt', () => {
  assert.equal(classify('Fix the failing checkout test'), 'Bug fix');
  assert.equal(classify('the login page crashes on Safari'), 'Bug fix');
  assert.equal(classify('Add a dark mode toggle'), 'Feature');
  assert.equal(classify('Write unit tests for the parser'), 'Tests');
  assert.equal(classify('Refactor the retry logic'), 'Refactor or migration');
  assert.equal(classify('Migrate us from Jest to Vitest'), 'Refactor or migration');
  assert.equal(classify('Update the README install section'), 'Docs');
  assert.equal(classify('Review PR #412'), 'Code review');
  assert.equal(classify('How does the cache invalidation work?'), 'Question or exploration');
  assert.equal(classify('ok'), 'Other');
  assert.equal(classify(null), 'Other');
});

test('names the repository from the git root above the working directory, or the folder name', () => {
  const root = mkdtempSync(join(tmpdir(), 'spend-'));
  const repo = join(root, 'billing');
  mkdirSync(join(repo, '.git'), { recursive: true });
  mkdirSync(join(repo, 'packages', 'api'), { recursive: true });
  assert.equal(repoOf(join(repo, 'packages', 'api')), 'billing');
  assert.equal(repoOf('/no/such/place/shop-web'), 'shop-web');
  assert.equal(repoOf(undefined), '(unknown)');
});

test('amounts and token counts', () => {
  assert.equal(parseAmount('400M'), 400e6);
  assert.equal(parseAmount('1.5k'), 1500);
  assert.equal(parseAmount('2B'), 2e9);
  assert.equal(parseAmount('250'), 250);
  assert.ok(Number.isNaN(parseAmount('lots')));
  assert.equal(formatTokens(90235), '90.2K');
  assert.equal(formatTokens(312_400_000), '312.4M');
  assert.equal(formatTokens(950), '950');
});

test('breaks usage down by repository, task and model over the window', () => {
  const out = analyze(opts());
  assert.equal(out.from, '2026-11-13');
  assert.equal(out.to, '2026-12-13');
  assert.equal(out.total.tokens, 90235, 'the October session is outside the window');
  assert.equal(out.sessions, 3);
  assert.deepEqual(out.by_repo.map((r) => [r.name, r.tokens, r.sessions]), [['shop-web', 35020, 1], ['payments-service', 31500, 1], ['shop-api', 23715, 1]]);
  assert.deepEqual(out.by_task.map((r) => r.name), ['Feature', 'Refactor or migration', 'Bug fix']);
  assert.deepEqual(out.by_agent.map((r) => [r.name, r.tokens]), [['Claude Code', 58735], ['Codex', 31500]]);
  assert.equal(out.by_model[0].name, 'claude-sonnet-test');
  assert.equal(out.budget, null);
  assert.ok(!JSON.stringify(out).includes('dark mode'), 'prompts never leave the analysis');
});

test('prints the report with every section', () => {
  const text = report(analyze(opts()));
  assert.match(text, /^# Agent spend: 2026-11-13 → 2026-12-13/);
  assert.match(text, /90\.2K tokens in 3 sessions across 3 repositories \(Claude Code 58\.7K, Codex 31\.5K\)\./);
  assert.match(text, /## By repository/);
  assert.match(text, /\| shop-web \| 1 \| 20 \| 4\.0K \| 30\.0K \| 1\.0K \| 35\.0K \| 39% \|/);
  assert.match(text, /## By kind of task/);
  assert.match(text, /\| Feature \| 1 \| 35\.0K \| 39% \| 35\.0K \|/);
  assert.match(text, /## By model/);
});

test('warns when the budget is nearly used', () => {
  const near = analyze(opts({ budget: parseAmount('100K') }));
  assert.deepEqual([near.budget.used_pct, near.budget.status], [90, 'warning']);
  assert.match(report(near), /⚠ Budget warning: 90% of the 100\.0K-token budget is used \(90\.2K\)\. The largest share is shop-web \(39%\)\./);
  const ok = analyze(opts({ budget: parseAmount('1M') }));
  assert.equal(ok.budget.status, 'ok');
  assert.match(report(ok), /Budget: 9% of the 1\.0M-token budget is used \(90\.2K\)\./);
  const over = analyze(opts({ budget: parseAmount('50K') }));
  assert.equal(over.budget.status, 'over');
  assert.match(report(over), /⚠ Over budget: 180% of the 50\.0K-token budget is used/);
});

test('a calendar month projects the month-end total against the budget', () => {
  const out = analyze(opts({ month: '2026-12', budget: parseAmount('200K') }));
  assert.deepEqual([out.from, out.to], ['2026-12-01', '2026-12-13']);
  // 90,235 tokens in 12.5 days of a 31-day month → 223,783 projected, over a 200K budget.
  assert.equal(out.budget.projected, 223783);
  assert.equal(out.budget.status, 'warning');
  assert.match(report(out), /At this pace the month ends near 223\.8K tokens, over the budget\./);
  const past = analyze(opts({ month: '2026-10' }));
  assert.equal(past.total.tokens, 4);
  assert.deepEqual([past.from, past.to], ['2026-10-01', '2026-10-31']);
});

test('estimates cost with your own prices, and the budget follows the currency', () => {
  const dir = mkdtempSync(join(tmpdir(), 'spend-'));
  const prices = join(dir, 'prices.json');
  writeFileSync(prices, JSON.stringify({ currency: 'USD', models: { 'claude-sonnet': { input: 3, cache_write: 3.75, cache_read: 0.3, output: 15 } } }));
  const out = analyze(opts({ prices: JSON.parse(readFileSync(prices, 'utf8')), budget: 1 }));
  // sonnet-test: input 35, cache write 7000, cache read 48000, output 1500 → 0.000105 + 0.02625 + 0.0144 + 0.0225
  assert.equal(out.total.cost.toFixed(4), '0.0633');
  assert.deepEqual(out.unpriced, ['claude-haiku-test', 'gpt-test-codex']);
  assert.equal(out.budget.unit, 'USD');
  const text = report(out);
  assert.match(text, /\| Cost \(USD\) \|/);
  assert.match(text, /No price for claude-haiku-test, gpt-test-codex: their cost is not counted\./);
  assert.match(text, /Budget: 6% of the 1\.00 USD budget is used \(0\.06 USD\)\./);
});

test('runs from the command line, with --json, and fails clearly on bad input', () => {
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, '--claude-dir', CLAUDE, '--codex-dir', CODEX, '--now', '2026-12-13T12:00:00Z', ...args], { encoding: 'utf8' });
  const md = run('--budget', '100K');
  assert.equal(md.status, 0, md.stderr);
  assert.match(md.stdout, /⚠ Budget warning/);
  const json = JSON.parse(run('--json').stdout);
  assert.equal(json.total.tokens, 90235);
  const bad = run('--budget', 'lots');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--budget/);
  const none = spawnSync(process.execPath, [SCRIPT, '--claude-dir', join(FIX, 'nowhere'), '--codex-dir', join(FIX, 'nowhere')], { encoding: 'utf8' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /No agent session logs found/);
});
