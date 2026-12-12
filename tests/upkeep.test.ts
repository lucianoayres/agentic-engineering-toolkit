// Upkeep: the monthly keyless checks, and what a green or red result changes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractLinks, extractModelIds, setVerified, smokeFailures, upkeepVerdict } from '../scripts/lib/upkeep.ts';

test('links are the external http(s) links of a README', () => {
  assert.deepEqual(extractLinks('See [docs](https://example.com/a), [local](../x.md), <https://example.org/b> and https://bare.example/c.\n```\ncurl https://in-code.example/\n```'), ['https://bare.example/c', 'https://example.com/a', 'https://example.org/b']);
});

test('model IDs are found wherever a tool names one', () => {
  assert.deepEqual(extractModelIds('model: claude-sonnet-4-5\nuse "claude-opus-5-5" or claude-haiku-4-5-20251001. Not claude-code.'), ['claude-haiku-4-5-20251001', 'claude-opus-5-5', 'claude-sonnet-4-5']);
});

test('a smoke run names the tools that failed to install', () => {
  assert.deepEqual(smokeFailures('✓ claude-code  agent-guardrails\n✗ codex        repo-readiness-audit (not installed)\n✗ claude plugin validate failed\n'), [{ tool: 'repo-readiness-audit', detail: 'codex: not installed' }, { tool: null, detail: 'claude plugin validate failed' }]);
});

test('green when every check passes; failing tests, a dead link and a renamed model ID make it red, per tool, and bug reports are listed', () => {
  const green = upkeepVerdict({ tests: { a: true, b: true }, smoke: [], links: [{ tool: 'a', url: 'https://ok.example/', status: 200 }], models: { a: ['claude-opus-5-5'] }, knownModels: new Set(['claude-opus-5-5']), bugs: [] });
  assert.deepEqual(green, { green: true, findings: [] });
  const red = upkeepVerdict({
    tests: { a: true, b: false },
    smoke: [],
    links: [{ tool: 'a', url: 'https://gone.example/', status: 404 }, { tool: 'a', url: 'https://shy.example/', status: 403 }],
    models: { b: ['claude-sonnet-3-7'] },
    knownModels: new Set(['claude-opus-5-5']),
    bugs: [{ number: 7, tool: 'a' }],
  });
  assert.equal(red.green, false);
  assert.deepEqual(red.findings, [
    { tool: 'a', check: 'link', detail: 'https://gone.example/ returns 404' },
    { tool: 'a', check: 'bug', detail: 'open bug report #7' },
    { tool: 'b', check: 'tests', detail: 'its tests fail' },
    { tool: 'b', check: 'model', detail: 'claude-sonnet-3-7 is not a current model ID' },
  ]);
  // An open bug report alone is listed but doesn't make the run red.
  const bugOnly = upkeepVerdict({ tests: { a: true }, smoke: [], links: [], models: {}, knownModels: null, bugs: [{ number: 7, tool: 'a' }] });
  assert.equal(bugOnly.green, true);
  assert.equal(bugOnly.findings.length, 1);
  // Without the model list (page unreachable), model IDs aren't judged.
  assert.equal(upkeepVerdict({ tests: {}, smoke: [], links: [], models: { b: ['claude-sonnet-3-7'] }, knownModels: null, bugs: [] }).green, true);
});

test("a green run only moves each active tool's verified date", () => {
  const yaml = 'slug: a\nname: A\nversion: 1.0.0\nverified: 2026-11-15\nstatus: active\n';
  assert.equal(setVerified(yaml, '2026-12-15'), yaml.replace('2026-11-15', '2026-12-15'));
  const needs = yaml.replace('active', 'needs-update');
  assert.equal(setVerified(needs, '2026-12-15'), needs);
});
