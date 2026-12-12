// The build run's guard: which Sundays it skips, and when the catch-up has nothing to do.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builderGuard, parseRuns } from '../scripts/lib/builder.ts';

test('the build run skips Sundays that fall on the 1st, 10th or 25th (the busy nights)', () => {
  assert.equal(builderGuard('2026-12-13', []).go, true);
  assert.equal(builderGuard('2027-01-10', []).go, false);
  assert.match(builderGuard('2027-01-10', []).reason, /10th/);
  assert.equal(builderGuard('2027-08-01', []).go, false);
  assert.equal(builderGuard('2027-07-25', []).go, false);
});

test("the catch-up stops when today's item merged, parked or is waiting for review", () => {
  for (const result of ['merged', 'parked', 'waiting']) {
    const g = builderGuard('2026-12-13', parseRuns(`{"date":"2026-12-13","item":"new:x","result":"${result}"}\n`));
    assert.equal(g.go, false);
    assert.match(g.reason, new RegExp(result));
  }
  // A dry run or an earlier week doesn't count, and a run that stopped mid-way leaves work to finish.
  assert.equal(builderGuard('2026-12-13', parseRuns('{"date":"2026-12-13","item":"new:x","result":"dry-run"}\n{"date":"2026-12-06","item":"new:y","result":"merged"}\n')).go, true);
  const partial = builderGuard('2026-12-13', parseRuns('{"date":"2026-12-13","item":"new:x","result":"started"}\n'));
  assert.equal(partial.go, true);
  assert.equal(partial.resume, 'new:x');
});

test('the run log rejects malformed lines', () => {
  assert.throws(() => parseRuns('{"date":"2026-12-13","item":"new:x","result":"maybe"}\n'));
});

test('a planted failure fails the gates whatever the repository holds', async () => {
  const { checkRepo } = await import('../scripts/lib/gates.ts');
  const { REPO } = await import('./helpers.ts');
  process.env.TOOLKIT_PLANT_FAILURE = '1';
  try {
    assert.ok(checkRepo(REPO).some((f) => f.gate === 'planted'));
  } finally {
    delete process.env.TOOLKIT_PLANT_FAILURE;
  }
  assert.ok(!checkRepo(REPO).some((f) => f.gate === 'planted'));
});
