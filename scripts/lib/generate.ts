// Generated files: catalog.json, the marketplace manifest, each tool's plugin.json,
// the README's generated sections and docs/compatibility.md. All come from goals/ and
// tools/*/tool.yaml, and are deterministic (no timestamps), so `npm run check` can
// compare them with what is committed.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AGENT_LABEL, AGENTS, AUTHOR, MARKETPLACE, REPO_URL, SITE_URL, TYPE_LABEL,
  hasPluginComponents, installCommands, README_PARTS, readmeParts, releaseTag, sortedGoals, sortedListings, sortedTools, toolUrl,
  type Goal, type Listing, type Rec, type Tool,
} from './model.ts';

export const DESCRIPTION = 'Open-source agent tools to level up your engineering organization.';

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

export function catalog(root: string, goalRecs: Rec<Goal>[], toolRecs: Rec<Tool>[], listingRecs: Rec<Listing>[] = []) {
  const goals = sortedGoals(goalRecs);
  const tools = sortedTools(toolRecs);
  const listings = sortedListings(listingRecs);
  return {
    name: MARKETPLACE,
    description: DESCRIPTION,
    repo: REPO_URL,
    site: SITE_URL,
    license: 'MIT',
    goals: goals.map((g) => ({
      slug: g.slug,
      title: g.title,
      question: g.question,
      answer: g.answer,
      reading: g.reading ?? [],
      tools: tools.filter((t) => t.goal === g.slug).map((t) => t.slug),
      listings: listings.filter((l) => l.goal === g.slug).map((l) => l.slug),
    })),
    tools: tools.map((t) => {
      const parts = readmeParts(root, t.slug);
      return {
      slug: t.slug,
      name: t.name,
      goal: t.goal,
      type: t.type,
      job: t.job,
      agents: t.agents,
      version: t.version,
      verified: t.verified,
      status: t.status,
      ...(t.superseded_by ? { superseded_by: t.superseded_by } : {}),
      start_here: t.start_here,
      requires: t.requires,
      network: t.network,
      reads: t.reads,
      keywords: t.keywords,
      path: `tools/${t.slug}`,
      url: toolUrl(t.slug),
      release_tag: releaseTag(t),
      install: hasPluginComponents(root, t.slug) ? installCommands(t.slug) : null,
      answer: parts.answer,
      readme: Object.fromEntries(Object.entries(README_PARTS).map(([key, heading]) => [key, parts.sections[heading] ?? ''])),
    };
    }),
    listings: listings.map((l) => ({
      slug: l.slug,
      name: l.name,
      goal: l.goal,
      type: l.type,
      job: l.job,
      agents: l.agents,
      keywords: l.keywords,
      url: `https://github.com/${l.repo}`,
      install: isPluginListing(l) ? installCommands(l.slug) : null,
    })),
  };
}

/** An environment is set up from its own repository, so it never joins the marketplace. */
const isPluginListing = (l: Listing) => l.type !== 'environment';

export function marketplace(root: string, toolRecs: Rec<Tool>[], listingRecs: Rec<Listing>[] = []) {
  return {
    $schema: 'https://anthropic.com/claude-code/marketplace.schema.json',
    name: MARKETPLACE,
    description: DESCRIPTION,
    owner: AUTHOR,
    plugins: sortedTools(toolRecs)
      .filter((t) => hasPluginComponents(root, t.slug))
      .map((t) => ({
        name: t.slug,
        source: `./tools/${t.slug}`,
        description: t.job,
        version: t.version,
        category: t.goal,
        keywords: t.keywords,
        homepage: toolUrl(t.slug),
        license: 'MIT',
      }))
      .concat(
        sortedListings(listingRecs).filter(isPluginListing).map((l) => ({
          name: l.slug,
          source: { source: 'url', url: `https://github.com/${l.repo}.git` },
          description: l.job,
          category: l.goal,
          keywords: l.keywords,
          homepage: `https://github.com/${l.repo}`,
        })) as never[],
      ),
  };
}

export function pluginJson(t: Tool) {
  return {
    $schema: 'https://anthropic.com/claude-code/plugin.schema.json',
    name: t.slug,
    version: t.version,
    description: t.job,
    author: AUTHOR,
    homepage: toolUrl(t.slug),
    repository: REPO_URL,
    license: 'MIT',
    keywords: t.keywords,
  };
}

const install = (t: Tool) => installCommands(t.slug).claude_code;

function startHere(tools: Tool[], goals: Goal[]): string {
  const order = (t: Tool) => goals.findIndex((g) => g.slug === t.goal);
  const starters = tools.filter((t) => t.start_here).sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
  if (starters.length === 0) return '_The first tools are being prepared. Watch the repo to hear when they ship._';
  return starters
    .map((t) => `### [${t.name}](tools/${t.slug}/)\n\n${t.job}\n\n\`\`\`sh\n${install(t)}\n\`\`\``)
    .join('\n\n');
}

function statusNote(t: Tool): string {
  if (t.status === 'needs-update') return ' _(needs update)_';
  if (t.status === 'superseded') return ' _(superseded)_';
  return '';
}

function catalogTables(goals: Goal[], tools: Tool[], listings: Listing[] = []): string {
  const agents = (list: Tool['agents']) => list.map((a) => AGENT_LABEL[a]).join(', ') || 'Any CI';
  const sections = goals
    .map((g) => {
      const mine = tools.filter((t) => t.goal === g.slug);
      const theirs = listings.filter((l) => l.goal === g.slug);
      if (mine.length + theirs.length === 0) return '';
      const rows = [
        ...mine.map((t) => ({ name: t.name, row: `| [${t.name}](tools/${t.slug}/)${statusNote(t)} | ${t.job} | ${TYPE_LABEL[t.type]} | ${agents(t.agents)} |` })),
        ...theirs.map((l) => ({ name: l.name, row: `| [${l.name}](https://github.com/${l.repo}) ↗ | ${l.job} | ${TYPE_LABEL[l.type]} | ${agents(l.agents)} |` })),
      ]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((r) => r.row);
      return [`### ${g.title}`, '', `_${g.question}_`, '', '| Tool | What it does | Type | Works with |', '|---|---|---|---|', ...rows].join('\n');
    })
    .filter(Boolean);
  return sections.length ? sections.join('\n\n') : '_No tools yet._';
}

function badges(n: number): string {
  return [
    '[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)',
    `[![CI](${REPO_URL}/actions/workflows/ci.yml/badge.svg)](${REPO_URL}/actions/workflows/ci.yml)`,
    `[![Tools](https://img.shields.io/badge/tools-${n}-informational.svg)](#tools-by-goal)`,
    '![Works with Claude Code and Codex](https://img.shields.io/badge/works%20with-Claude%20Code%20%7C%20Codex-555.svg)',
  ].join(' ');
}

export const README_SECTIONS = ['badges', 'start-here', 'catalog'] as const;

export function readmeSections(goalRecs: Rec<Goal>[], toolRecs: Rec<Tool>[], listingRecs: Rec<Listing>[] = []): Record<(typeof README_SECTIONS)[number], string> {
  const goals = sortedGoals(goalRecs);
  const tools = sortedTools(toolRecs);
  const listings = sortedListings(listingRecs);
  return { badges: badges(tools.length + listings.length), 'start-here': startHere(tools, goals), catalog: catalogTables(goals, tools, listings) };
}

const marker = (name: string) => [`<!-- generated:${name} -->`, `<!-- /generated:${name} -->`] as const;

/** Replaces each generated section of a README; throws if a marker pair is missing. */
export function fillReadme(readme: string, sections: Record<string, string>): string {
  let out = readme;
  for (const [name, body] of Object.entries(sections)) {
    const [open, close] = marker(name);
    const a = out.indexOf(open);
    const b = out.indexOf(close);
    if (a === -1 || b === -1 || b < a) throw new Error(`README.md is missing the ${open} … ${close} markers`);
    out = `${out.slice(0, a + open.length)}\n${body}\n${out.slice(b)}`;
  }
  return out;
}

export function compatibility(toolRecs: Rec<Tool>[]): string {
  const tools = sortedTools(toolRecs);
  const head = [
    '# Compatibility',
    '',
    '<!-- Generated by `npm run build` from each tool\'s tool.yaml. Do not edit by hand. -->',
    '',
    'Every tool is re-verified monthly: its tests run against the latest Claude Code and Codex, and it is installed from the marketplace with both. "Last verified" is the date of the latest passing run.',
    '',
  ];
  if (tools.length === 0) return [...head, '_No tools yet._', ''].join('\n');
  const yes = (t: Tool, a: (typeof AGENTS)[number]) => (t.agents.includes(a) ? 'Yes' : '—');
  const rows = tools.map(
    (t) => `| [${t.name}](../tools/${t.slug}/) | ${t.version} | ${yes(t, 'claude-code')} | ${yes(t, 'codex')} | ${t.verified} | ${t.status} |`,
  );
  return [...head, '| Tool | Version | Claude Code | Codex | Last verified | Status |', '|---|---|---|---|---|---|', ...rows, ''].join('\n');
}

const STATUS_OPEN = '<!-- generated:status -->';
const STATUS_CLOSE = '<!-- /generated:status -->';

/** A tool README with its status note (Needs update, Superseded) before the first section, or none when active. */
export function toolReadme(readme: string, t: Pick<Tool, 'slug' | 'version' | 'status' | 'superseded_by'>, names: Map<string, string>): string {
  const a = readme.indexOf(STATUS_OPEN);
  const b = readme.indexOf(STATUS_CLOSE);
  let out = a !== -1 && b > a ? readme.slice(0, a) + readme.slice(b + STATUS_CLOSE.length).replace(/^\n+/, '') : readme;
  let note = '';
  if (t.status === 'needs-update') note = `> **Needs update.** This version (${t.version}) failed its latest check against the newest Claude Code or Codex. It still installs; an update will follow.`;
  if (t.status === 'superseded') {
    const by = t.superseded_by ?? '';
    note = by.startsWith('native:')
      ? `> **Superseded.** ${by.replace(/^native:\s*/, '')} now does this job. Version ${t.version} still installs and works.`
      : `> **Superseded.** Use [${names.get(by) ?? by}](../${by}/) instead. Version ${t.version} still installs and works.`;
  }
  if (!note) return out;
  const h2 = out.search(/^## /m);
  const at = h2 === -1 ? out.length : h2;
  out = `${out.slice(0, at)}${STATUS_OPEN}\n${note}\n${STATUS_CLOSE}\n\n${out.slice(at)}`;
  return out;
}

/** Every generated file: repo-relative path → expected content. */
export function generatedFiles(root: string, goals: Rec<Goal>[], tools: Rec<Tool>[], listings: Rec<Listing>[] = []): Map<string, string> {
  const files = new Map<string, string>();
  files.set('catalog.json', json(catalog(root, goals, tools, listings)));
  files.set('.claude-plugin/marketplace.json', json(marketplace(root, tools, listings)));
  for (const t of sortedTools(tools)) {
    if (hasPluginComponents(root, t.slug)) files.set(`tools/${t.slug}/.claude-plugin/plugin.json`, json(pluginJson(t)));
  }
  files.set('docs/compatibility.md', compatibility(tools));
  const names = new Map(sortedTools(tools).map((t) => [t.slug, t.name]));
  for (const t of sortedTools(tools)) {
    const path = join(root, 'tools', t.slug, 'README.md');
    if (existsSync(path)) {
      const readme = readFileSync(path, 'utf8');
      const want = toolReadme(readme, t, names);
      if (want !== readme) files.set(`tools/${t.slug}/README.md`, want);
    }
  }
  const readmePath = join(root, 'README.md');
  if (existsSync(readmePath)) files.set('README.md', fillReadme(readFileSync(readmePath, 'utf8'), readmeSections(goals, tools, listings)));
  return files;
}
