import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { audit, draft, repoFiles, report } from '../skills/repo-readiness-audit/scripts/audit.mjs';

const SCRIPT = new URL('../skills/repo-readiness-audit/scripts/audit.mjs', import.meta.url).pathname;

/** Creates a git repository from { path: content } and commits it. */
function repo(files, { commit = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'audit-'));
  for (const [p, content] of Object.entries(files).filter(([, c]) => c !== undefined)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), content);
  }
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { stdio: 'ignore' });
  git('init', '-q');
  if (commit) {
    git('add', '-A');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init');
  }
  return dir;
}
const byId = (r) => Object.fromEntries(r.checks.map((c) => [c.id, c.points]));

const READY = {
  'AGENTS.md': '# AGENTS.md\n\nA shop API.\n\n```sh\npnpm test\n```\n',
  'package.json': JSON.stringify({ packageManager: 'pnpm@9.0.0', scripts: { test: 'vitest run', lint: 'eslint .', typecheck: 'tsc --noEmit', build: 'tsc', dev: 'vite' } }),
  'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  'tsconfig.json': '{}',
  'eslint.config.js': 'export default [];\n',
  '.github/workflows/ci.yml': 'on: push\n',
  '.nvmrc': '22\n',
  '.gitignore': 'node_modules\n.env\n',
  'README.md': '# Shop\n\n## Getting started\n\npnpm install\n',
  'src/index.ts': 'export {};\n',
};

test('a well-prepared repository scores 100 (A) and gives no fixes', () => {
  const r = audit(repo(READY));
  assert.equal(r.score, 100, report(r));
  assert.equal(r.grade, 'A');
  assert.deepEqual(r.fixes, []);
  assert.deepEqual(r.commands, { install: 'pnpm install', test: 'pnpm run test', lint: 'pnpm run lint', typecheck: 'pnpm run typecheck', build: 'pnpm run build', run: 'pnpm run dev' });
});

test('a bare repository fails, and the biggest fix comes first', () => {
  const r = audit(repo({ 'main.go': 'package main\n' }));
  assert.ok(r.score < 40, report(r));
  assert.equal(r.grade, 'F');
  assert.equal(r.fixes[0].check, 'agent-brief');
  assert.ok(!r.fixes.some((f) => f.check === 'brief-quality'), 'no duplicate fix for a brief that does not exist');
});

test('CLAUDE.md alone earns most of the brief points and a fix to add AGENTS.md', () => {
  const r = audit(repo({ 'CLAUDE.md': 'Run `make test`.\n', Makefile: 'test:\n\tgo test ./...\n', 'go.mod': 'module x\n' }));
  assert.equal(byId(r)['agent-brief'], 15);
  assert.match(r.fixes.find((f) => f.check === 'agent-brief').fix, /@AGENTS\.md/);
  assert.equal(r.commands.test, 'make test', 'a Makefile target wins over the language default');
});

test('detects Python with uv, Go, Rust and plain unittest projects', () => {
  const py = audit(repo({ 'pyproject.toml': '[tool.pytest.ini_options]\n[tool.ruff]\n[tool.mypy]\n', 'uv.lock': '' }));
  assert.deepEqual([py.commands.install, py.commands.test, py.commands.lint, py.commands.typecheck], ['uv sync', 'uv run pytest', 'uv run ruff check .', 'uv run mypy .']);
  assert.equal(audit(repo({ 'Cargo.toml': '[package]\n' })).commands.test, 'cargo test');
  assert.equal(audit(repo({ 'go.mod': 'module x\n' })).commands.test, 'go test ./...');
  const plain = audit(repo({ 'tests/test_app.py': 'import unittest\n', 'evals/test_x.py': 'import unittest\n' }));
  assert.equal(plain.commands.test, 'python3 -m unittest discover -s tests');
});

test('secrets: committed credential files cost points; ignored .env and token-free .npmrc do not', () => {
  const leaked = audit(repo({ '.env': 'TOKEN=x\n', '.npmrc': '//registry.npmjs.org/:_authToken=abc\n' }));
  assert.equal(byId(leaked)['secrets-hygiene'], 0);
  assert.match(leaked.checks.find((c) => c.id === 'secrets-hygiene').detail, /committed: \.env, \.npmrc/);
  const fine = audit(repo({ '.gitignore': '.env\n', '.npmrc': 'package-lock=false\n' }));
  assert.equal(byId(fine)['secrets-hygiene'], 10);
});

test('works outside git, and skips dependency folders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audit-plain-'));
  mkdirSync(join(dir, 'node_modules', 'x'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', 'x', 'index.js'), '');
  writeFileSync(join(dir, 'app.js'), '');
  assert.deepEqual(repoFiles(dir), { git: false, files: ['app.js'] });
  assert.equal(audit(dir).files, 1);
});

test('the draft AGENTS.md has the detected commands, the folders and placeholders to fill', () => {
  const dir = repo({ ...READY, 'AGENTS.md': undefined, 'docs/a.md': '' }, {});
  const r = audit(dir);
  const md = draft(r, repoFiles(dir).files);
  assert.match(md, /^# AGENTS\.md/);
  assert.match(md, /pnpm run test +# run the tests/);
  assert.match(md, /- `src\/`: <!-- what lives here -->/);
  assert.match(md, /Run `pnpm run test` before every commit/);
  assert.ok(md.split('\n').length < 60);
});

test('command line: report, --json and --draft, and never writes files', () => {
  const dir = repo({ 'package.json': JSON.stringify({ scripts: { test: 'jest' } }), 'package-lock.json': '{}' });
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, dir, ...a], { encoding: 'utf8' });
  assert.match(run().stdout, /^# Agent readiness: \d+\/100 \([A-F]\)/);
  assert.equal(JSON.parse(run('--json').stdout).commands.install, 'npm ci');
  assert.match(run('--draft').stdout, /npm test +# run the tests/);
  assert.equal(execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }), '');
  assert.equal(spawnSync(process.execPath, [SCRIPT, '/no/such/dir'], { encoding: 'utf8' }).status, 2);
});
