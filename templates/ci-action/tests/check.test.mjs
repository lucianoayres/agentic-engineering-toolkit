import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { longFiles } from '../bin/check.mjs';

const sample = new URL('./fixtures/sample', import.meta.url).pathname;

test('finds files over the limit, longest first', () => {
  assert.deepEqual(longFiles(sample, 10), [{ file: 'long.txt', lines: 31 }]);
  assert.deepEqual(longFiles(sample, 100), []);
});

test('exits 1 with a list when files are too long, 0 otherwise', () => {
  const run = (max) => spawnSync(process.execPath, ['bin/check.mjs', sample, '--max-lines', String(max)], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
  const bad = run(10);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /long\.txt \(31 lines\)/);
  assert.equal(run(100).status, 0);
});
