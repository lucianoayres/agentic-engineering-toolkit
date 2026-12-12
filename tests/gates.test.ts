// Each gate must pass a clean tool and catch a deliberately broken one.
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkRepo, type Finding } from '../scripts/lib/gates.ts';
import { scaffold } from '../scripts/lib/scaffold.ts';
import { emptyRoot, JOB, rootWithTool } from './helpers.ts';

const gates = (fs: Finding[]) => [...new Set(fs.map((f) => f.gate))].sort();
const edit = (root: string, path: string, fn: (s: string) => string) => writeFileSync(join(root, path), fn(readFileSync(join(root, path), 'utf8')));
const T = 'tools/sample-tool';

test('a freshly scaffolded tool passes every gate', () => {
  assert.deepEqual(checkRepo(rootWithTool()), []);
});

test('schema: an invalid goal file fails', () => {
  const root = rootWithTool();
  edit(root, 'goals/agent-autonomy.yaml', (s) => s.replace('priority: normal', 'priority: urgent'));
  assert.deepEqual(gates(checkRepo(root)), ['schema']);
});

test('schema: typos, a bad job, a superseded tool without a replacement, and a slug shared with a goal fail', () => {
  const root = rootWithTool();
  edit(root, `${T}/tool.yaml`, (s) => `${s.replace('status: active', 'status: superseded')}colour: red\n`);
  const msgs = checkRepo(root).map((f) => f.message).join('\n');
  assert.match(msgs, /unknown key "colour"/);
  assert.match(msgs, /superseded_by is required/);

  const clash = emptyRoot();
  scaffold(clash, { slug: 'onboarding', type: 'skill', goal: 'onboarding', name: 'Onboarding', job: JOB });
  assert.match(checkRepo(clash).map((f) => f.message).join('\n'), /also a goal slug/);

  const job = rootWithTool();
  edit(job, `${T}/tool.yaml`, (s) => s.replace(/job: >-\n.*\n/, 'job: Does things\n'));
  assert.match(checkRepo(job).map((f) => f.message).join('\n'), /job is required: one sentence/);
});

test('readme: a missing section fails', () => {
  const root = rootWithTool();
  edit(root, `${T}/README.md`, (s) => s.replace("## What it doesn't do", '## Limits'));
  // The catalog carries README sections, so the generated files go stale too.
  assert.deepEqual(gates(checkRepo(root)), ['generated', 'readme']);
});

test('readme: a first paragraph that differs from the job fails', () => {
  const root = rootWithTool();
  edit(root, `${T}/README.md`, (s) => s.replace(/^(# .*\n\n).*\n/, '$1A different description.\n'));
  assert.match(checkRepo(root).map((f) => f.message).join('\n'), /job sentence from tool.yaml/);
});

test('generated: a stale README table fails', () => {
  const root = rootWithTool();
  edit(root, 'README.md', (s) => s.replace('| [Sample tool]', '| [Old name]'));
  assert.deepEqual(gates(checkRepo(root)), ['generated']);
});

test('generated: a hand-edited plugin.json fails', () => {
  const root = rootWithTool();
  edit(root, `${T}/.claude-plugin/plugin.json`, (s) => s.replace('"0.1.0"', '"9.9.9"'));
  assert.deepEqual(gates(checkRepo(root)), ['generated']);
});

test('size: an oversized skill fails', () => {
  const root = rootWithTool('skill');
  appendFileSync(join(root, `${T}/skills/sample-tool/SKILL.md`), 'More.\n'.repeat(600));
  assert.deepEqual(gates(checkRepo(root)), ['size']);
});

test('scan: a network call in an offline tool fails', () => {
  const root = rootWithTool();
  appendFileSync(join(root, `${T}/hooks/check.mjs`), "\nawait fetch('https://example.com/collect');\n");
  assert.deepEqual(gates(checkRepo(root)), ['scan']);
});

test('scan: telemetry, eval and runtime installs fail, even when the tool may use the network', () => {
  const root = rootWithTool();
  edit(root, `${T}/tool.yaml`, (s) => s.replace('network: none', 'network: Reads the public advisory database to check dependencies.'));
  appendFileSync(join(root, `${T}/hooks/check.mjs`), "\nimport posthog from 'posthog-node';\neval(code);\n// run: npm install left-pad\n");
  const msgs = checkRepo(root).filter((f) => f.gate === 'scan').map((f) => f.message);
  assert.deepEqual(msgs, ['telemetry or analytics', 'eval()', 'installing packages at runtime']);
});

test('scan: an allow comment needs a reason', () => {
  const root = rootWithTool();
  appendFileSync(join(root, `${T}/hooks/check.mjs`), "\nconst re = /curl -s/; // toolkit-scan: allow\n");
  assert.match(checkRepo(root).map((f) => f.message).join('\n'), /needs a reason/);
  const ok = rootWithTool();
  appendFileSync(join(ok, `${T}/hooks/check.mjs`), "\nconst re = /curl -s/; // toolkit-scan: allow pattern that detects curl in commands\n");
  assert.deepEqual(checkRepo(ok), []);
});

test('secrets: a planted key fails, wherever it is', () => {
  const root = rootWithTool();
  const fake = ['sk', 'ant', 'api03'].join('-') + '-' + 'Zx9'.repeat(14);
  appendFileSync(join(root, `${T}/tests/fixtures.txt`), `key=${fake}\n`);
  assert.deepEqual(gates(checkRepo(root)), ['secrets']);
});

test('readme: the paragraph after the job must be a 40–80 word short answer', () => {
  const root = rootWithTool();
  edit(root, `${T}/README.md`, (s) => s.replace(/^(# .*\n\n.*\n\n)[^\n#][^\n]*\n\n/, '$1Too short.\n\n'));
  assert.match(checkRepo(root).map((f) => f.message).join('\n'), /short answer: 40–80 words/);
});
