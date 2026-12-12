import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { analyze, detectAdoption, median, report } from '../skills/adoption-impact-report/scripts/report.mjs';

const SCRIPT = new URL('../skills/adoption-impact-report/scripts/report.mjs', import.meta.url).pathname;
const DAY = 86400000;
const START = Date.parse('2026-01-01T12:00:00Z');
const NOW = START + 200 * DAY;

/** A repository whose history is built from steps with fixed dates. */
function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'impact-'));
  const git = (args, at, author = 'Ana <ana@example.com>') => {
    const date = new Date(at).toISOString();
    const [name, email] = author.match(/^(.*) <(.*)>$/).slice(1);
    return execFileSync('git', ['-C', dir, ...args], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email },
    });
  };
  execFileSync('git', ['-C', dir, 'init', '-q', '-b', 'main']);
  let n = 0;
  const commit = (at, { file = `f${n}.txt`, lines = 1, message, author } = {}) => {
    n++;
    writeFileSync(join(dir, file), 'x\n'.repeat(lines) + `${n}\n`);
    git(['add', file], at, author);
    git(['commit', '-q', '-m', message ?? `change ${n}`], at, author);
  };
  const merge = (branch, startAt, mergeAt, commitsOnBranch = 2) => {
    git(['checkout', '-q', '-b', branch], startAt);
    for (let i = 0; i < commitsOnBranch; i++) commit(startAt + i * 3600000, { file: `${branch}-${i}.txt` });
    git(['checkout', '-q', 'main'], mergeAt);
    git(['merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch], mergeAt);
  };
  return { dir, commit, merge };
}

test('median', () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
});

test('detects adoption from the first agent instructions file, then from AI co-authored commits', () => {
  const r = repo();
  r.commit(START, { message: 'start' });
  r.commit(START + 10 * DAY, { message: 'tune\n\nCo-Authored-By: Claude <noreply@anthropic.com>' });
  assert.deepEqual(detectAdoption(r.dir, 'main'), { date: '2026-01-11', source: 'first commit co-authored by an AI agent' });
  r.commit(START + 30 * DAY, { file: 'AGENTS.md', message: 'add agent brief' });
  assert.deepEqual(detectAdoption(r.dir, 'main'), { date: '2026-01-31', source: 'first commit adding AGENTS.md' });
});

test('compares equal windows before and after adoption', () => {
  const r = repo();
  const pivot = START + 60 * DAY;
  // Before: 4 small changes over 30 days, one revert. After: 8 bigger changes, 2 AI co-authored.
  for (let i = 0; i < 4; i++) r.commit(pivot - (28 - i * 7) * DAY, { lines: 4 });
  r.commit(pivot - 2 * DAY, { message: 'Revert "change 2"\n\nThis reverts commit abc.' });
  for (let i = 0; i < 8; i++) r.commit(pivot + (1 + i * 3) * DAY, { lines: 20, file: i % 2 ? 'hot.txt' : `n${i}.txt`, message: i < 2 ? 'feat\n\nCo-authored-by: Codex <codex@openai.com>' : 'feat' });
  r.commit(pivot + 5 * DAY, { author: 'dependabot[bot] <bot@github.com>', message: 'bump' });
  const out = analyze(r.dir, { adoption: '2026-03-02', window: 30, branch: 'main', now: NOW });
  assert.equal(out.window_days, 30);
  assert.deepEqual([out.before.from, out.before.to, out.after.to], ['2026-01-31', '2026-03-02', '2026-04-01']);
  assert.equal(out.before.changes, 5);
  assert.equal(out.after.changes, 8, 'the bot change is excluded');
  assert.equal(out.before.revert_pct, 20);
  assert.equal(out.after.revert_pct, 0);
  assert.ok(out.after.median_lines > out.before.median_lines);
  assert.equal(out.after.ai_pct, 25);
  assert.ok(out.after.rework_pct > 0, 'hot.txt is changed again within 21 days');
  const text = report(out);
  assert.match(text, /^# AI adoption impact: /);
  assert.match(text, /\| Changes merged per week \| 1\.2 \| 1\.9 \| \+60% \|/);
  assert.match(text, /\| Reverts \(% of changes\) \| 20% \| 0% \| −20 pts \|/);
});

test('cycle time comes from merge commits: first branch commit to merge', () => {
  const r = repo();
  r.commit(START);
  const pivot = START + 60 * DAY;
  for (let i = 0; i < 5; i++) r.merge(`b${i}`, pivot - (25 - i * 5) * DAY, pivot - (25 - i * 5) * DAY + 48 * 3600000);
  for (let i = 0; i < 5; i++) r.merge(`a${i}`, pivot + (2 + i * 5) * DAY, pivot + (2 + i * 5) * DAY + 6 * 3600000);
  const out = analyze(r.dir, { adoption: '2026-03-02', window: 30, branch: 'main', now: NOW });
  assert.equal(out.before.cycle_hours, 48);
  assert.equal(out.after.cycle_hours, 6);
  assert.match(report(out), /\| Median cycle time \(n=5 \/ 5\) \| 2 days \| 6 h \| −88% \|/);
});

test('with pull request data, cycle time is opened → merged; too few samples show n/a', () => {
  const r = repo();
  r.commit(START);
  r.commit(START + 70 * DAY);
  const prs = join(r.dir, 'prs.json');
  const pr = (opened, hours) => ({ number: 1, createdAt: new Date(opened).toISOString(), mergedAt: new Date(opened + hours * 3600000).toISOString(), additions: 1, deletions: 1 });
  const pivot = START + 60 * DAY;
  writeFileSync(prs, JSON.stringify([...[1, 2, 3, 4, 5].map((d) => pr(pivot - d * DAY, 10)), pr(pivot + DAY, 2)]));
  const out = analyze(r.dir, { adoption: '2026-03-02', window: 30, branch: 'main', now: NOW, prsFile: prs });
  assert.equal(out.before.cycle_hours, 10);
  assert.equal(out.after.cycle_hours, null);
  assert.equal(out.after.cycle_samples, 1);
  assert.match(out.cycle_source, /GitHub/);
});

test('refuses when adoption is unknown or too recent', () => {
  const r = repo();
  r.commit(START);
  assert.throws(() => analyze(r.dir, { branch: 'main', now: NOW }), /Pass --adoption/);
  assert.throws(() => analyze(r.dir, { branch: 'main', adoption: '2026-07-15', now: NOW }), /at least 14 are needed/);
});

test('command line: report, --json, and a clear error outside a repository', () => {
  const r = repo();
  r.commit(START);
  r.commit(START + 20 * DAY, { file: 'CLAUDE.md' });
  r.commit(START + 40 * DAY);
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, r.dir, '--branch', 'main', ...a], { encoding: 'utf8' });
  assert.match(run().stdout, /first commit adding CLAUDE\.md/);
  assert.equal(JSON.parse(run('--json').stdout).adoption.date, '2026-01-21');
  const outside = spawnSync(process.execPath, [SCRIPT, tmpdir()], { encoding: 'utf8' });
  assert.equal(outside.status, 2);
  assert.match(outside.stderr, /not a git repository/i);
});
