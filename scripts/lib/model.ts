// The toolkit's data model: goals (goals/<slug>.yaml) and tools (tools/<slug>/tool.yaml).
// Runs under plain Node (type stripping): local imports need the .ts extension.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { parse } from 'yaml';

export const MARKETPLACE = 'agentic-engineering-toolkit';
export const REPO = 'lucianoayres/agentic-engineering-toolkit';
export const REPO_URL = `https://github.com/${REPO}`;
export const SITE_URL = 'https://lucianoayres.com/tools/';
export const AUTHOR = { name: 'Luciano Ayres', url: 'https://lucianoayres.com' };

export const TYPES = ['skill', 'hooks', 'subagent', 'plugin', 'mcp', 'eval-kit', 'ci-action'] as const;
/** Listings only: something set up from its own repository (a container, say), not installed as a plugin. */
export const LISTING_TYPES = ['skill', 'hooks', 'subagent', 'plugin', 'mcp', 'eval-kit', 'environment'] as const;
export const AGENTS = ['claude-code', 'codex'] as const;
export const STATUSES = ['active', 'needs-update', 'superseded'] as const;
export const PRIORITIES = ['pin', 'normal', 'paused'] as const;

export type ToolType = (typeof TYPES)[number];
export type ListingType = (typeof LISTING_TYPES)[number];
export type Agent = (typeof AGENTS)[number];

export const TYPE_LABEL: Record<ToolType | ListingType, string> = {
  skill: 'Skill',
  hooks: 'Hooks',
  subagent: 'Subagent',
  plugin: 'Plugin',
  mcp: 'MCP server',
  'eval-kit': 'Eval kit',
  'ci-action': 'CI action',
  environment: 'Environment',
};
export const AGENT_LABEL: Record<Agent, string> = { 'claude-code': 'Claude Code', codex: 'Codex' };

export type Goal = {
  slug: string;
  order: number;
  title: string;
  question: string;
  answer: string;
  priority: (typeof PRIORITIES)[number];
  reading?: string[];
  notes?: string;
  /** Terms that show demand for the goal in the site's coverage (signals). */
  keywords?: string[];
};

export type Tool = {
  slug: string;
  name: string;
  goal: string;
  type: ToolType;
  job: string;
  agents: Agent[];
  version: string;
  verified: string;
  status: (typeof STATUSES)[number];
  superseded_by?: string;
  start_here: boolean;
  requires: string[];
  network: string;
  reads: string[];
  keywords: string[];
};

/** A tool that lives in its own repository and is listed in this marketplace. */
export type Listing = {
  slug: string;
  name: string;
  goal: string;
  type: ListingType;
  job: string;
  agents: Agent[];
  repo: string;
  keywords: string[];
};

/** A file as loaded: its parsed data, path relative to the repo root, and slug from its name. */
export type Rec<T> = { slug: string; file: string; data: Partial<T> & Record<string, unknown>; error?: string };

export function readYaml(path: string): { data: Record<string, unknown>; error?: string } {
  try {
    const data = parse(readFileSync(path, 'utf8'));
    if (data === null || typeof data !== 'object' || Array.isArray(data)) return { data: {}, error: 'must be a YAML mapping' };
    return { data };
  } catch (e) {
    return { data: {}, error: `invalid YAML: ${(e as Error).message.split('\n')[0]}` };
  }
}

export function loadGoals(root: string): Rec<Goal>[] {
  const dir = join(root, 'goals');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .sort()
    .map((f) => {
      const { data, error } = readYaml(join(dir, f));
      return { slug: f.replace(/\.yaml$/, ''), file: `goals/${f}`, data, error };
    });
}

export function loadListings(root: string): Rec<Listing>[] {
  const dir = join(root, 'listings');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .sort()
    .map((f) => {
      const { data, error } = readYaml(join(dir, f));
      return { slug: f.replace(/\.yaml$/, ''), file: `listings/${f}`, data, error };
    });
}

export function sortedListings(recs: Rec<Listing>[]): Listing[] {
  return recs.map((r) => r.data as Listing).sort((a, b) => a.name.localeCompare(b.name));
}

export function toolDirs(root: string): string[] {
  const dir = join(root, 'tools');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

export function loadTools(root: string): Rec<Tool>[] {
  return toolDirs(root).map((slug) => {
    const file = `tools/${slug}/tool.yaml`;
    if (!existsSync(join(root, file))) return { slug, file, data: {}, error: 'missing tool.yaml' };
    const { data, error } = readYaml(join(root, file));
    return { slug, file, data, error };
  });
}

/** Goals sorted by their `order`, then slug. Assumes the records passed validation. */
export function sortedGoals(recs: Rec<Goal>[]): Goal[] {
  return recs
    .map((r) => r.data as Goal)
    .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
}

/** Tools sorted by name. Assumes the records passed validation. */
export function sortedTools(recs: Rec<Tool>[]): Tool[] {
  return recs.map((r) => r.data as Tool).sort((a, b) => a.name.localeCompare(b.name));
}

/** True when the tool ships plugin components, so it belongs in the marketplace. */
export function hasPluginComponents(root: string, slug: string): boolean {
  const dir = join(root, 'tools', slug);
  return ['skills', 'agents', 'hooks/hooks.json', '.mcp.json', 'commands'].some((p) => existsSync(join(dir, p)));
}

/** Every file under dir, as paths relative to dir, sorted. */
export function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const visit = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) visit(p);
      else if (e.isFile()) out.push(relative(dir, p));
    }
  };
  visit(dir);
  return out.sort();
}

export function fileSize(path: string): number {
  return statSync(path).size;
}

export const installCommands = (slug: string) => ({
  claude_code: `claude plugin install ${slug}@${MARKETPLACE}`,
  codex: `codex plugin add ${slug}@${MARKETPLACE}`,
});

export const releaseTag = (t: Pick<Tool, 'slug' | 'version'>) => `${t.slug}--v${t.version}`;
export const toolUrl = (slug: string) => `${REPO_URL}/tree/main/tools/${slug}`;

// --- README parts (the site builds tool pages from these) ---------------------------

/** README sections the catalog carries, keyed for the site. */
export const README_PARTS = {
  example_output: 'Example output',
  use: 'Use',
  configuration: 'Configuration',
  rolling_out: 'Rolling it out to a team',
  limits: "What it doesn't do",
} as const;

/** Relative links in a tool README, made absolute GitHub URLs (images keep working on the site). */
export function absoluteLinks(md: string, slug: string): string {
  return md.replace(/(\]\()([^)\s]+)(\))/g, (all, open, href, close) => {
    if (/^([a-z]+:|#|\/)/i.test(href)) return all;
    const path = posix.normalize(posix.join('tools', slug, href));
    return `${open}${REPO_URL}/blob/main/${path}${close}`;
  });
}

/** The paragraph after the job (the short answer) and the README's H2 sections. */
export function readmeParts(root: string, slug: string): { answer: string; sections: Record<string, string> } {
  const file = join(root, 'tools', slug, 'README.md');
  if (!existsSync(file)) return { answer: '', sections: {} };
  const text = readFileSync(file, 'utf8');
  const head = text.split(/^## /m)[0];
  const paras = head.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const answer = (paras[2] ?? '').replace(/\s+/g, ' ');
  const sections: Record<string, string> = {};
  let inFence = false;
  let current: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (current) sections[current] = absoluteLinks(buf.join('\n').trim(), slug);
  };
  for (const line of text.split('\n')) {
    if (/^(```|~~~)/.test(line)) inFence = !inFence;
    if (!inFence && line.startsWith('## ')) {
      flush();
      current = line.slice(3).trim();
      buf = [];
    } else if (current) buf.push(line);
  }
  flush();
  return { answer, sections };
}
