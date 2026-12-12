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
  for (const g of cat.goals) assert.deepEqual(Object.keys(g), ['slug', 'title', 'question', 'answer', 'reading', 'tools', 'listings']);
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

test('a listing joins the marketplace with a git URL source, the catalog and the README, but has no release', async () => {
  const { cpSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { build } = await import('../scripts/build.ts');
  const root = rootWithTool();
  mkdirSync(join(root, 'listings'));
  writeFileSync(join(root, 'listings', 'outside.yaml'), [
    'slug: outside', 'name: Outside tool', 'goal: scale-agents', 'type: plugin',
    'job: A plugin that lives in its own repository and is listed here.', 'agents: [claude-code]',
    'repo: someone/outside-tool', 'keywords: [harness]', '',
  ].join('\n'));
  build(root);
  const market = JSON.parse(read(root, '.claude-plugin/marketplace.json'));
  assert.deepEqual(market.plugins.find((p: { name: string }) => p.name === 'outside').source, { source: 'url', url: 'https://github.com/someone/outside-tool.git' });
  const cat = JSON.parse(read(root, 'catalog.json'));
  assert.equal(cat.listings[0].install.claude_code, 'claude plugin install outside@agentic-engineering-toolkit');
  assert.deepEqual(cat.goals.find((g: { slug: string }) => g.slug === 'scale-agents').listings, ['outside']);
  assert.match(read(root, 'README.md'), /\| \[Outside tool\]\(https:\/\/github\.com\/someone\/outside-tool\) ↗ \|/);
  assert.match(read(root, 'README.md'), /badge\/tools-2-/);
  void cpSync;
});

test('a listing with a slug used by a tool or a bad repo fails the schema gate', async () => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { checkRepo } = await import('../scripts/lib/gates.ts');
  const root = rootWithTool();
  mkdirSync(join(root, 'listings'));
  writeFileSync(join(root, 'listings', 'sample-tool.yaml'), 'slug: sample-tool\nname: Other\ngoal: scale-agents\ntype: plugin\njob: A plugin that lives in its own repository and is listed here.\nagents: [codex]\nrepo: not a repo\nkeywords: [x]\n');
  const msgs = checkRepo(root).map((f) => f.message).join('\n');
  assert.match(msgs, /already used by a goal or a tool/);
  assert.match(msgs, /repo must be a public GitHub repository/);
});

test('the catalog carries each tool\'s short answer and README sections, with links made absolute', async () => {
  const { writeFileSync } = await import('node:fs');
  const { build } = await import('../scripts/build.ts');
  const root = rootWithTool();
  const readme = read(root, 'tools/sample-tool/README.md').replace('## Configuration\n', '## Configuration\n\nSee [the guide](../../docs/rolling-out.md), the [changelog](CHANGELOG.md) and [the site](https://lucianoayres.com/).\n');
  writeFileSync(join(root, 'tools/sample-tool/README.md'), readme);
  build(root);
  const t = JSON.parse(read(root, 'catalog.json')).tools[0];
  const words = t.answer.split(/\s+/).length;
  assert.ok(words >= 40 && words <= 80, `answer has ${words} words`);
  assert.deepEqual(Object.keys(t.readme), ['example_output', 'use', 'configuration', 'rolling_out', 'limits']);
  assert.match(t.readme.example_output, /```/);
  assert.match(t.readme.configuration, /\(https:\/\/github\.com\/lucianoayres\/agentic-engineering-toolkit\/blob\/main\/docs\/rolling-out\.md\)/);
  assert.match(t.readme.configuration, /\(https:\/\/github\.com\/lucianoayres\/agentic-engineering-toolkit\/blob\/main\/tools\/sample-tool\/CHANGELOG\.md\)/);
  assert.match(t.readme.configuration, /\(https:\/\/lucianoayres\.com\/\)/);
  assert.doesNotMatch(t.readme.use, /^## /m);
});
