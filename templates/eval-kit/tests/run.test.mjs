import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grade, loadCases, report, runCases } from '../skills/__SLUG__/scripts/run.mjs';

const cases = loadCases(new URL('../skills/__SLUG__/cases', import.meta.url).pathname);

test('grades contains and not_contains, case-insensitively', () => {
  assert.deepEqual(grade('Hello ada!', { contains: ['Ada'] }), { pass: true, problems: [] });
  assert.deepEqual(grade("I can't help", { contains: ['Ada'], not_contains: ["I can't"] }).problems, ['missing "Ada"', 'contains "I can\'t"']);
});

test('runs each case through the command', () => {
  const echo = runCases('cat', cases);
  assert.ok(echo.every((r) => r.pass), 'echoing the input contains the name');
  const refuse = runCases("echo \"I can't do that\"", cases);
  assert.ok(refuse.every((r) => !r.pass));
  assert.match(report(refuse), /0\/1 cases passed/);
});

test('a failing command is a failed case, not a crash', () => {
  const [r] = runCases('exit 3', cases);
  assert.equal(r.pass, false);
  assert.match(r.problems[0], /exit 3/);
});

test('a command that exits without reading its input is graded on its exit status and output', () => {
  // A large input fills the pipe, so writing it always hits a closed pipe (EPIPE).
  const big = [{ ...cases[0], input: 'x'.repeat(1 << 20) }];
  const [failed] = runCases('exit 3', big);
  assert.match(failed.problems[0], /exit 3/);
  const [answered] = runCases('echo "Hello Ada"', big);
  assert.equal(answered.pass, true, answered.problems.join('; '));
});
