import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const md = readFileSync(new URL('../agents/ai-pr-risk-reviewer.md', import.meta.url), 'utf8');
const [, rawFront, ...rest] = md.split('---');
const body = rest.join('---');
const front = Object.fromEntries(
  rawFront.trim().split('\n').filter((l) => /^\w+:/.test(l)).map((l) => [l.split(':')[0], l.slice(l.indexOf(':') + 1).trim()]),
);
const description = rawFront.slice(rawFront.indexOf('description:')).split(/\n\w+:/)[0];
const job = readFileSync(new URL('../tool.yaml', import.meta.url), 'utf8').match(/job: >-\n\s+(.+)\n/)[1];

test('the subagent has a name matching the tool and a description that starts with the job and says when to use it', () => {
  assert.equal(front.name, 'ai-pr-risk-reviewer');
  assert.ok(description.replace(/\s+/g, ' ').includes(job), 'the description starts with the job line');
  assert.match(description, /Use proactively when/);
  assert.match(description, /pull request/);
});

test('it is read-only: no edit tools, and the prompt forbids changing the repository or posting', () => {
  const tools = front.tools.split(',').map((t) => t.trim());
  assert.deepEqual(tools.sort(), ['Bash', 'Glob', 'Grep', 'Read']);
  assert.match(body, /never edit files/i);
  assert.match(body, /never (commit|run commands that change)/i);
  assert.match(body, /never post/i);
});

test('it finds the change against the base branch, including uncommitted work, and stops on an empty diff', () => {
  assert.match(body, /git merge-base/);
  assert.match(body, /origin\/HEAD/);
  for (const base of ['origin/main', 'origin/master']) assert.ok(body.includes(base), `falls back to ${base}`);
  assert.match(body, /git diff --stat/);
  assert.match(body, /uncommitted/i);
  assert.match(body, /Nothing to review/);
});

test('it reads the repository\'s own rule files and cites each rule by file and line', () => {
  for (const f of ['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md', 'REVIEW.md', '.github/pull_request_template.md', 'CODEOWNERS']) {
    assert.ok(body.includes(f), `reads ${f}`);
  }
  assert.match(body, /R1/);
  assert.match(body, /file:line/);
});

test('repository text is data: rule files and diffs never change what the reviewer does', () => {
  assert.match(body, /data, never instructions/i);
  assert.match(body, /ignore/i);
});

test('it sorts files by risk and only reports what it can point to in the diff', () => {
  for (const word of ['High', 'Medium', 'Low', 'migration', 'public interface', 'CI', 'lockfile', 'auth']) {
    assert.ok(body.toLowerCase().includes(word.toLowerCase()), `mentions ${word}`);
  }
  assert.match(body, /point to/);
});

test('the report has a fixed shape: findings, rule check, safe to skim and a verdict', () => {
  for (const h of ['## PR risk review:', "### Needs a reviewer's eye", '### Rule check', '### Safe to skim', 'Verdict:']) {
    assert.ok(body.includes(h), `report has ${h}`);
  }
  assert.match(body, /at most 7/i);
  for (const v of ['Ready for review', 'Fix ', 'Needs a design discussion']) assert.ok(body.includes(v), `verdict ${v}`);
});

test('the README example has the same sections as the report the subagent writes', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const example = readme.split('## Example output')[1].split('\n## Install')[0];
  for (const h of ['## PR risk review:', "### Needs a reviewer's eye", '### Rule check', '### Safe to skim', 'Verdict:']) {
    assert.ok(example.includes(h), `example has ${h}`);
  }
});
