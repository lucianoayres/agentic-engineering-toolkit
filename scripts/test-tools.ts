// Runs each tool's own tests (tools/<slug>/tests/*.test.mjs) with the network blocked:
// scripts/no-network.mjs is preloaded into the test process and every child process,
// and on Linux the run also happens inside an empty network namespace when allowed.
//   node scripts/test-tools.ts [slug …] [--root <dir>]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { toolDirs, walk } from './lib/model.ts';

const preload = pathToFileURL(resolve(import.meta.dirname, 'no-network.mjs')).href;

function netns(): string[] {
  if (process.platform !== 'linux') return [];
  const probe = spawnSync('unshare', ['-rn', 'true'], { stdio: 'ignore' });
  return probe.status === 0 ? ['unshare', '-rn'] : [];
}

export function testTool(root: string, slug: string): { ok: boolean; output: string } {
  const dir = join(root, 'tools', slug);
  const files = walk(join(dir, 'tests')).filter((f) => f.endsWith('.test.mjs')).map((f) => join('tests', f));
  if (files.length === 0) return { ok: false, output: `tools/${slug}: no tests (tests/*.test.mjs)` };
  const prefix = netns();
  const cmd = [...prefix, process.execPath, '--test', ...files];
  // NODE_TEST_CONTEXT is set when this runs inside another `node --test`; drop it so the
  // nested runner reports its own exit status.
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const r = spawnSync(cmd[0], cmd.slice(1), {
    cwd: dir,
    encoding: 'utf8',
    // Tests that make throwaway git repositories must not depend on the machine's signing setup.
    env: { ...env, NODE_OPTIONS: `--import=${preload}`, CLAUDE_PLUGIN_ROOT: dir, GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'commit.gpgsign', GIT_CONFIG_VALUE_0: 'false', GIT_CONFIG_KEY_1: 'tag.gpgsign', GIT_CONFIG_VALUE_1: 'false' },
  });
  return { ok: r.status === 0, output: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const rootAt = args.indexOf('--root');
  const root = rootAt === -1 ? process.cwd() : resolve(args[rootAt + 1]);
  const named = args.filter((a, i) => !a.startsWith('--') && i !== rootAt + 1);
  const slugs = named.length ? named : toolDirs(root);
  let failed = 0;
  for (const slug of slugs) {
    if (!existsSync(join(root, 'tools', slug))) { console.error(`✗ no tool "${slug}"`); failed++; continue; }
    const r = testTool(root, slug);
    console.log(`${r.ok ? '✓' : '✗'} ${slug}`);
    if (!r.ok) { failed++; console.log(r.output); }
  }
  if (slugs.length === 0) console.log('No tools to test yet.');
  process.exit(failed ? 1 : 0);
}
