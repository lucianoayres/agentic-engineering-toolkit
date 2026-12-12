import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { countByExtension, table } from '../skills/__SLUG__/scripts/report.mjs';

test('SKILL.md has a name matching the tool and a description that says when to use it', () => {
  const md = readFileSync(new URL('../skills/__SLUG__/SKILL.md', import.meta.url), 'utf8');
  assert.match(md, /^---\nname: __SLUG__\n/);
  assert.match(md, /Use when/);
});

test('counts files by extension, largest first', () => {
  const rows = countByExtension(new URL('./fixtures/sample', import.meta.url).pathname);
  assert.deepEqual(rows, [['.js', 2], ['.md', 1]]);
  assert.equal(table(rows).split('\n')[2], '| .js | 2 |');
});
