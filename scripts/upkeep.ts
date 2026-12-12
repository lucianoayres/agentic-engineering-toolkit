// npm run upkeep [-- --write] [--require-agents] — the monthly keyless checks: every tool's tests, an install smoke run
// with the installed Claude Code and Codex (when both are on the PATH), external links in tool
// READMEs, Claude model IDs against the published model list, and open bug reports. Prints the
// verdict as JSON (.toolkit/upkeep.json). With --write and a green verdict, sets every active tool's
// verified date to today and rebuilds the generated files.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from './build.ts';
import { loadTools, REPO, walk } from './lib/model.ts';
import { bugReports } from './lib/signals.ts';
import { extractLinks, extractModelIds, setVerified, smokeFailures, upkeepVerdict } from './lib/upkeep.ts';
import { testTool } from './test-tools.ts';

const root = process.cwd();
const today = process.env.TOOLKIT_TODAY ?? new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const tools = loadTools(root).map((r) => r.data as { slug: string; status: string });
const notes: string[] = [];

const tests = Object.fromEntries(tools.map((t) => [t.slug, testTool(root, t.slug).ok]));

const has = (cmd: string) => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;
let smoke: { tool: string | null; detail: string }[] = [];
const agents: Record<string, string> = {};
if (has('claude') && has('codex')) {
  agents['claude-code'] = execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim();
  agents.codex = execFileSync('codex', ['--version'], { encoding: 'utf8' }).trim();
  const r = spawnSync('bash', ['scripts/install-smoke.sh', root], { encoding: 'utf8' });
  smoke = smokeFailures(`${r.stdout}${r.stderr}`);
  if (r.status !== 0 && smoke.length === 0) smoke = [{ tool: null, detail: 'install smoke run failed' }];
} else if (process.argv.includes('--require-agents')) smoke = [{ tool: null, detail: 'claude or codex is not installed, so nothing was checked against them' }];
else notes.push('smoke skipped: claude or codex is not installed');

async function status(url: string): Promise<number> {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'agentic-engineering-toolkit link check' } });
      if (res.ok || method === 'GET') return res.status;
    } catch {
      if (method === 'GET') return 0;
    }
  }
  return 0;
}
const links: { tool: string | null; url: string; status: number }[] = [];
for (const t of tools) {
  for (const url of extractLinks(readFileSync(join(root, 'tools', t.slug, 'README.md'), 'utf8'))) {
    if (url.startsWith(`https://github.com/${REPO}`)) continue; // this repo: checked by the relative-link test
    links.push({ tool: t.slug, url, status: await status(url) });
  }
}

const models: Record<string, string[]> = {};
for (const t of tools) {
  const ids = walk(join(root, 'tools', t.slug)).filter((f) => !f.startsWith('demo/')).flatMap((f) => extractModelIds(readFileSync(join(root, 'tools', t.slug, f), 'utf8')));
  if (ids.length) models[t.slug] = [...new Set(ids)].sort();
}
let knownModels: Set<string> | null = null;
if (Object.keys(models).length) {
  try {
    const page = await (await fetch('https://docs.claude.com/en/docs/about-claude/models/overview', { signal: AbortSignal.timeout(20000) })).text();
    knownModels = new Set(extractModelIds(page));
  } catch {
    notes.push('model list unreachable: model IDs not judged');
  }
}

let bugs: { number: number; tool: string | null }[] = [];
try {
  // TOOLKIT_BUGS_FILE: a saved issues list, for testing upkeep without real bug reports.
  if (process.env.TOOLKIT_BUGS_FILE) throw Object.assign(new Error('file'), { file: process.env.TOOLKIT_BUGS_FILE });
  const res = await fetch(`https://api.github.com/repos/${REPO}/issues?state=open&labels=bug&per_page=100`, { headers: { 'User-Agent': 'agentic-engineering-toolkit upkeep', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  bugs = bugReports(await res.json(), new Set(tools.map((t) => t.slug)));
} catch (e) {
  const file = (e as { file?: string }).file;
  if (file) bugs = bugReports(JSON.parse(readFileSync(file, 'utf8')), new Set(tools.map((t) => t.slug)));
  else notes.push(`bug reports unreachable: ${(e as Error).message}`);
}

const verdict = upkeepVerdict({ tests, smoke, links, models, knownModels, bugs });
const report = { date: today, ...verdict, agents, notes };
writeFileSync(join(root, '.toolkit', 'upkeep.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (verdict.green && process.argv.includes('--write')) {
  for (const t of tools) {
    const file = join(root, 'tools', t.slug, 'tool.yaml');
    writeFileSync(file, setVerified(readFileSync(file, 'utf8'), today));
  }
  build(root);
  console.log(`Verified dates set to ${today}.`);
}
