import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const md = readFileSync(new URL('../agents/__SLUG__.md', import.meta.url), 'utf8');
const front = Object.fromEntries(
  md.split('---')[1].trim().split('\n').filter((l) => /^\w+:/.test(l)).map((l) => [l.split(':')[0], l.slice(l.indexOf(':') + 1).trim()]),
);

test('the subagent has a name matching the tool, a description and read-only tools', () => {
  assert.equal(front.name, '__SLUG__');
  assert.match(md, /Use proactively when/);
  assert.ok(!/\b(Edit|Write)\b/.test(front.tools), 'a reviewer must not edit files');
});
