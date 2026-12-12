// npm run signals — writes .toolkit/signals.json: demand per goal from the site's feed, popularity
// ranks from the site's catalog, Claude Code and Codex changes that touch tool formats, and open bug
// reports (number and tool only). A source that can't be read keeps last week's value and is listed
// under "unavailable". GITHUB_TOKEN is optional (higher API limits).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadGoals, loadTools, REPO, sortedGoals } from './lib/model.ts';
import { agentChanges, bugReports, goalDemand, parseFeed, parseLlms } from './lib/signals.ts';
import type { Signals } from './lib/toolkit-files.ts';

const root = process.cwd();
const FILE = join(root, '.toolkit', 'signals.json');
const today = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); // Recife
const prev: Partial<Signals> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const unavailable: string[] = [];
const headers = (accept = 'application/json') => ({
  'User-Agent': 'agentic-engineering-toolkit signals',
  Accept: accept,
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
});
// The site's bot protection sometimes refuses requests from CI runners, so site sources get three
// tries a little apart; a source still refused keeps last week's value.
async function get(name: string, url: string, github = false): Promise<string | null> {
  let error = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: github ? headers() : { 'User-Agent': 'agentic-engineering-toolkit signals' } });
      if (res.ok) return await res.text();
      error = `HTTP ${res.status}`;
      if (res.status !== 403 && res.status < 500) break;
    } catch (e) {
      error = (e as Error).message;
    }
    if (attempt < 3) await new Promise((r) => setTimeout(r, 15000 * attempt));
  }
  unavailable.push(`${name}: ${error}`);
  return null;
}

const goals = sortedGoals(loadGoals(root));
const slugs = new Set(loadTools(root).map((t) => t.slug));

const feed = await get('site feed', 'https://lucianoayres.com/ai-brief/feed.xml');
const llms = feed ? null : await get('site llms.txt', 'https://lucianoayres.com/llms.txt');
const items = feed ? parseFeed(feed) : llms ? parseLlms(llms) : null;
if (items && !feed) unavailable.splice(unavailable.findIndex((u) => u.startsWith('site feed')), 1);
const demand = items ? goalDemand(items, goals, today) : (prev.demand ?? {});

const catalog = await get('site catalog', 'https://lucianoayres.com/tools/catalog.json');
const ranks: Record<string, number> = catalog
  ? Object.fromEntries((JSON.parse(catalog).tools ?? []).filter((t: { rank?: number }) => t.rank).map((t: { slug: string; rank: number }) => [t.slug, t.rank]).sort(([a]: [string], [b]: [string]) => a.localeCompare(b)))
  : (prev.ranks ?? {});

const agents: Signals['agents'] = {};
const claude = await get('Claude Code changelog', 'https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md');
agents['claude-code'] = claude ? agentChanges(claude, prev.agents?.['claude-code']?.latest ?? null) : { latest: prev.agents?.['claude-code']?.latest ?? null, changes: [] };
const codexJson = await get('Codex releases', 'https://api.github.com/repos/openai/codex/releases?per_page=30', true);
if (codexJson) {
  const md = (JSON.parse(codexJson) as { tag_name: string; body: string | null; prerelease: boolean; draft: boolean }[])
    .filter((r) => !r.prerelease && !r.draft && /\d+\.\d+\.\d+$/.test(r.tag_name))
    .map((r) => `## ${/(\d+\.\d+\.\d+)$/.exec(r.tag_name)![1]}\n${r.body ?? ''}\n`)
    .join('\n');
  agents.codex = agentChanges(md, prev.agents?.codex?.latest ?? null);
} else agents.codex = { latest: prev.agents?.codex?.latest ?? null, changes: [] };

const issues = await get('bug reports', `https://api.github.com/repos/${REPO}/issues?state=open&labels=bug&per_page=100`, true);
const bugs = issues ? bugReports(JSON.parse(issues), slugs) : (prev.bugs ?? []);

const signals = { date: today, demand, ranks, agents, bugs, unavailable };
writeFileSync(FILE, `${JSON.stringify(signals, null, 2)}\n`);
console.log(JSON.stringify(signals, null, 2));
