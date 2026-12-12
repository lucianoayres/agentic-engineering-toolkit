import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { generatedFiles } from '../scripts/lib/generate.ts';
import { loadGoals, loadTools } from '../scripts/lib/model.ts';
import { emptyRoot, JOB, rootWithTool } from './helpers.ts';

const read = (root: string, p: string) => readFileSync(join(root, p), 'utf8');

test('output is deterministic', () => {
  const root = rootWithTool();
  const a = generatedFiles(root, loadGoals(root), loadTools(root));
  const b = generatedFiles(root, loadGoals(root), loadTools(root));
  assert.deepEqual([...a], [...b]);
});

test('the catalog is public data only: no goal priority or notes', () => {
  const cat = JSON.parse(read(rootWithTool(), 'catalog.json'));
  assert.equal(cat.goals.length, 8);
  for (const g of cat.goals) assert.deepEqual(Object.keys(g), ['slug', 'title', 'question', 'answer', 'reading', 'tools']);
  const [t] = cat.tools;
  assert.equal(t.job, JOB);
  assert.deepEqual(t.install, {
    claude_code: 'claude plugin install sample-tool@agentic-engineering-toolkit',
    codex: 'codex plugin add sample-tool@agentic-engineering-toolkit',
  });
  assert.equal(t.release_tag, 'sample-tool--v0.1.0');
});

test('name and job are identical in the catalog, marketplace, plugin.json and README', () => {
  const root = rootWithTool();
  const market = JSON.parse(read(root, '.claude-plugin/marketplace.json'));
  const plugin = JSON.parse(read(root, 'tools/sample-tool/.claude-plugin/plugin.json'));
  assert.equal(market.plugins[0].description, JOB);
  assert.equal(market.plugins[0].source, './tools/sample-tool');
  assert.equal(plugin.description, JOB);
  assert.match(read(root, 'README.md'), new RegExp(`\\| \\[Sample tool\\]\\(tools/sample-tool/\\) \\| ${JOB.replace(/[.,]/g, '\\$&')} \\|`));
});

test('a CI action is in the catalog but not the marketplace, and has no install commands', () => {
  const root = rootWithTool('ci-action');
  assert.equal(JSON.parse(read(root, '.claude-plugin/marketplace.json')).plugins.length, 0);
  assert.equal(JSON.parse(read(root, 'catalog.json')).tools[0].install, null);
  assert.match(read(root, 'README.md'), /\| CI action \| Any CI \|/);
});

test('with no tools, the README says so instead of showing empty tables', () => {
  const root = emptyRoot();
  const files = generatedFiles(root, loadGoals(root), loadTools(root));
  assert.match(files.get('README.md')!, /_No tools yet._/);
  assert.match(files.get('README.md')!, /badge\/tools-0-/);
});
