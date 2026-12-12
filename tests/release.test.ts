import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { loadTools, type Tool } from '../scripts/lib/model.ts';
import { buildZip, changelogSection, pending } from '../scripts/release.ts';
import { rootWithTool } from './helpers.ts';

test('only versions without a tag are pending', () => {
  const root = rootWithTool();
  assert.deepEqual(pending(root, new Set()).map((t) => t.slug), ['sample-tool']);
  assert.deepEqual(pending(root, new Set(['sample-tool--v0.1.0'])), []);
});

test('the zip holds the tool and a one-plugin marketplace, without tests', () => {
  const root = rootWithTool('hooks');
  const tool = loadTools(root)[0].data as Tool;
  const zip = buildZip(root, tool);
  const files = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter(Boolean).sort();
  assert.ok(files.includes('sample-tool/.claude-plugin/marketplace.json'));
  assert.ok(files.includes('sample-tool/sample-tool/hooks/check.mjs'));
  assert.ok(files.includes('sample-tool/sample-tool/.claude-plugin/plugin.json'));
  assert.ok(!files.some((f) => f.includes('/tests/')), files.join('\n'));
  const market = JSON.parse(execFileSync('unzip', ['-p', zip, 'sample-tool/.claude-plugin/marketplace.json'], { encoding: 'utf8' }));
  assert.equal(market.name, 'agentic-engineering-toolkit');
  assert.deepEqual(market.plugins.map((p: { source: string }) => p.source), ['./sample-tool']);
  assert.equal(changelogSection(root, tool), '- First release.');
});
