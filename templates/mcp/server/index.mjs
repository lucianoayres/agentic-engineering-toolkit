#!/usr/bin/env node
// A local MCP server over stdio (newline-delimited JSON-RPC 2.0), with no dependencies.
// It exposes one tool; replace TOOLS and the handlers with the real job.
import { readdirSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { createInterface } from 'node:readline';

const SERVER = { name: '__SLUG__', version: '0.1.0' };

export const TOOLS = {
  list_files: {
    description: 'Lists the files in a directory of the current repository.',
    inputSchema: { type: 'object', properties: { dir: { type: 'string', description: 'Directory, relative to the repository root' } } },
    run: ({ dir = '.' }) => {
      if (isAbsolute(dir) || dir.split(/[\\/]/).includes('..')) throw new Error('dir must stay inside the repository');
      return readdirSync(dir, { withFileTypes: true }).map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).sort().join('\n');
    },
  },
};

export function handle(msg) {
  const { id, method, params } = msg;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize':
      return ok({ protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: SERVER });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema })) });
    case 'tools/call': {
      const tool = TOOLS[params?.name];
      if (!tool) return fail(-32602, `unknown tool: ${params?.name}`);
      try {
        return ok({ content: [{ type: 'text', text: tool.run(params.arguments ?? {}) }] });
      } catch (e) {
        return ok({ content: [{ type: 'text', text: e.message }], isError: true });
      }
    }
    default:
      return id === undefined ? null : fail(-32601, `method not found: ${method}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rl = createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let reply;
    try { reply = handle(JSON.parse(line)); } catch { reply = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }; }
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
  });
}
