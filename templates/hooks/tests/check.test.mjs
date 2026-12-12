import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { decide } from '../hooks/check.mjs';

const bash = (command) => ({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });

test('denies a force-push with a reason', () => {
  const out = decide(bash('git push --force origin main'));
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /force-with-lease/);
});

test('allows normal pushes and --force-with-lease', () => {
  assert.equal(decide(bash('git push origin main')), null);
  assert.equal(decide(bash('git push --force-with-lease origin feat')), null);
});

test('as a process: prints the decision for a match, nothing otherwise, and survives bad input', () => {
  const run = (input) => spawnSync(process.execPath, ['hooks/check.mjs'], { input, encoding: 'utf8' });
  assert.match(run(JSON.stringify(bash('git push -f'))).stdout, /"deny"/);
  assert.equal(run(JSON.stringify(bash('ls'))).stdout, '');
  const bad = run('not json');
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');
});
