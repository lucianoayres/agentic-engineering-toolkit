// Every template must scaffold into a tool that passes every gate and its own tests.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkRepo } from '../scripts/lib/gates.ts';
import { TYPES } from '../scripts/lib/model.ts';
import { testTool } from '../scripts/test-tools.ts';
import { rootWithTool } from './helpers.ts';

for (const type of TYPES) {
  test(`the ${type} template passes every gate and its own tests (network blocked)`, () => {
    const root = rootWithTool(type);
    assert.deepEqual(checkRepo(root), []);
    const r = testTool(root, 'sample-tool');
    assert.ok(r.ok, r.output);
  });
}

test('a tool that reaches the network fails its tests', async () => {
  const { appendFileSync } = await import('node:fs');
  const root = rootWithTool('skill');
  appendFileSync(
    `${root}/tools/sample-tool/tests/net.test.mjs`,
    "import { test } from 'node:test';\nimport net from 'node:net';\ntest('calls out', async () => { await new Promise((ok, no) => { const s = net.connect(443, '1.1.1.1', ok); s.on('error', no); }); });\n",
  );
  const r = testTool(root, 'sample-tool');
  assert.equal(r.ok, false);
});

test('scaffolding leaves no placeholder folders behind', async () => {
  const { readdirSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { rootWithTool } = await import('./helpers.ts');
  const root = rootWithTool('skill', 'leftover-check');
  const all: string[] = [];
  const visit = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { all.push(e.name); if (e.isDirectory()) visit(join(d, e.name)); } };
  visit(join(root, 'tools', 'leftover-check'));
  assert.ok(!all.some((n) => n.includes('__SLUG__')), all.join(', '));
});
