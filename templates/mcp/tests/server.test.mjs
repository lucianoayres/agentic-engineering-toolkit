import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

function session(messages) {
  const input = messages.map((m) => JSON.stringify(m)).join('\n') + '\n';
  const r = spawnSync(process.execPath, ['server/index.mjs'], { input, encoding: 'utf8' });
  return r.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

test('initializes, lists its tools and answers a call over stdio', () => {
  const [init, list, call] = session([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_files', arguments: { dir: 'server' } } },
  ]);
  assert.equal(init.result.serverInfo.name, '__SLUG__');
  assert.deepEqual(list.result.tools.map((t) => t.name), ['list_files']);
  assert.equal(call.result.content[0].text, 'index.mjs');
});

test('refuses paths outside the repository and unknown methods', () => {
  const [escape, absolute, unknown] = session([
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_files', arguments: { dir: '../..' } } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_files', arguments: { dir: '/etc' } } },
    { jsonrpc: '2.0', id: 3, method: 'nope' },
  ]);
  assert.equal(escape.result.isError, true);
  assert.equal(absolute.result.isError, true);
  assert.equal(unknown.error.code, -32601);
});
