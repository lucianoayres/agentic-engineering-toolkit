// The real repository: passes every gate, and its docs stay small and accurate.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkRepo, formatFindings } from '../scripts/lib/gates.ts';
import { REPO } from './helpers.ts';

const read = (p: string) => readFileSync(join(REPO, p), 'utf8');

test('the repository passes every gate', () => {
  const findings = checkRepo(REPO);
  assert.equal(findings.length, 0, formatFindings(findings));
});

test('AGENTS.md stays under 150 lines', () => {
  assert.ok(read('AGENTS.md').split('\n').length <= 150);
});

test('the standard repository files exist', () => {
  for (const f of ['LICENSE', 'SECURITY.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'docs/getting-started.md', 'docs/rolling-out.md', 'docs/security.md', 'docs/faq.md', 'docs/compatibility.md'])
    assert.ok(existsSync(join(REPO, f)), f);
});

test('the only issue form is the bug report, and blank issues are off', () => {
  assert.match(read('.github/ISSUE_TEMPLATE/config.yml'), /blank_issues_enabled: false/);
  assert.match(read('.github/ISSUE_TEMPLATE/bug.yml'), /^name: Something didn't work/m);
});

test('the README quick start installs from this marketplace with both agents', () => {
  const readme = read('README.md');
  assert.match(readme, /claude plugin marketplace add lucianoayres\/agentic-engineering-toolkit/);
  assert.match(readme, /codex plugin marketplace add lucianoayres\/agentic-engineering-toolkit/);
});

test('relative links in the README and docs point to files that exist', () => {
  for (const f of ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'docs/getting-started.md', 'docs/rolling-out.md', 'docs/security.md', 'docs/faq.md']) {
    const dir = join(REPO, f, '..');
    for (const [, href] of read(f).matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)) {
      if (/^[a-z]+:/.test(href)) continue;
      assert.ok(existsSync(join(dir, href)), `${f} links to missing ${href}`);
    }
  }
});
