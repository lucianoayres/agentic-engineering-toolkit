// Schema gate: goals and tools must be valid before anything is generated from them.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  AGENTS, LISTING_TYPES, PRIORITIES, STATUSES, TYPES, hasPluginComponents,
  type Goal, type Listing, type Rec, type Tool,
} from './model.ts';

export type Finding = { gate: string; path: string; message: string };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const GOAL_KEYS = ['slug', 'order', 'title', 'question', 'answer', 'priority', 'reading', 'notes', 'keywords'];
const TOOL_KEYS = [
  'slug', 'name', 'goal', 'type', 'job', 'agents', 'version', 'verified', 'status', 'superseded_by',
  'start_here', 'requires', 'network', 'reads', 'keywords',
];

export const MAX_START_HERE = 3;

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);

function validDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

export function validateGoal(rec: Rec<Goal>): Finding[] {
  const out: Finding[] = [];
  const bad = (message: string) => out.push({ gate: 'schema', path: rec.file, message });
  if (rec.error) return [{ gate: 'schema', path: rec.file, message: rec.error }];
  const g = rec.data;
  for (const k of Object.keys(g)) if (!GOAL_KEYS.includes(k)) bad(`unknown key "${k}"`);
  if (g.slug !== rec.slug) bad(`slug must match the file name ("${rec.slug}")`);
  if (!SLUG.test(rec.slug)) bad('file name must be a kebab-case slug');
  if (!Number.isInteger(g.order) || (g.order as number) < 1) bad('order must be a positive integer');
  if (!isStr(g.title) || g.title.length > 60) bad('title is required, at most 60 characters');
  if (!isStr(g.question) || !g.question.endsWith('?') || g.question.length > 120) bad('question is required, ends with "?", at most 120 characters');
  if (!isStr(g.answer) || words(g.answer) < 40 || words(g.answer) > 80) bad('answer is required, 40–80 words');
  if (!PRIORITIES.includes(g.priority as never)) bad(`priority must be one of ${PRIORITIES.join(', ')}`);
  if (g.reading !== undefined && !(isStrList(g.reading) && g.reading.every((p) => p.startsWith('/') && p.endsWith('/'))))
    bad('reading must be a list of site paths that start and end with "/"');
  if (g.notes !== undefined && typeof g.notes !== 'string') bad('notes must be text');
  if (g.keywords !== undefined && !(isStrList(g.keywords) && g.keywords.length <= 15)) bad('keywords must be a list of up to 15 terms');
  return out;
}

export function validateTool(root: string, rec: Rec<Tool>, goalSlugs: Set<string>, toolSlugs: Set<string>): Finding[] {
  const out: Finding[] = [];
  const bad = (message: string) => out.push({ gate: 'schema', path: rec.file, message });
  if (rec.error) return [{ gate: 'schema', path: rec.file, message: rec.error }];
  const t = rec.data;
  for (const k of Object.keys(t)) if (!TOOL_KEYS.includes(k)) bad(`unknown key "${k}"`);
  if (t.slug !== rec.slug) bad(`slug must match the folder name ("${rec.slug}")`);
  if (!SLUG.test(rec.slug)) bad('folder name must be a kebab-case slug');
  if (goalSlugs.has(rec.slug)) bad(`slug "${rec.slug}" is also a goal slug; tool and goal pages share /tools/<slug>/`);
  if (!isStr(t.name) || t.name.length < 3 || t.name.length > 40) bad('name is required, 3–40 characters');
  if (!isStr(t.goal) || !goalSlugs.has(t.goal)) bad(`goal must be one of the goals in goals/ (got "${String(t.goal)}")`);
  if (!TYPES.includes(t.type as never)) bad(`type must be one of ${TYPES.join(', ')}`);
  if (!isStr(t.job) || t.job.length < 40 || t.job.length > 160 || !t.job.endsWith('.') || /\n/.test(t.job))
    bad('job is required: one sentence, 40–160 characters, ending with a period');
  const agentsOk = Array.isArray(t.agents) && t.agents.every((a) => AGENTS.includes(a as never)) && new Set(t.agents).size === t.agents.length;
  if (!agentsOk || (t.type !== 'ci-action' && (t.agents as unknown[]).length === 0))
    bad(`agents must list ${AGENTS.join(' and/or ')} (may be empty only for a ci-action)`);
  if (!isStr(t.version) || !SEMVER.test(t.version)) bad('version must be semver, quoted if needed (e.g. 1.2.0)');
  if (!isStr(t.verified) || !validDate(t.verified)) bad('verified must be a date (YYYY-MM-DD)');
  if (!STATUSES.includes(t.status as never)) bad(`status must be one of ${STATUSES.join(', ')}`);
  if (t.status === 'superseded') {
    if (!isStr(t.superseded_by)) bad('superseded_by is required when status is superseded (a tool slug or "native: <feature>")');
    else if (!t.superseded_by.startsWith('native: ') && !toolSlugs.has(t.superseded_by)) bad(`superseded_by "${t.superseded_by}" is not a tool slug or "native: <feature>"`);
  } else if (t.superseded_by !== undefined) bad('superseded_by is only allowed when status is superseded');
  if (typeof t.start_here !== 'boolean') bad('start_here must be true or false');
  if (!Array.isArray(t.requires) || !t.requires.every(isStr)) bad('requires must be a list (empty if nothing is needed)');
  if (!isStr(t.network) || (t.network !== 'none' && t.network.length < 20)) bad('network must be "none" or a sentence explaining why the tool needs the network');
  if (!isStrList(t.reads) || t.reads.length === 0) bad('reads must list what the tool reads');
  if (!isStrList(t.keywords) || t.keywords.length < 1 || t.keywords.length > 10) bad('keywords must list 1–10 keywords');

  const dir = join(root, 'tools', rec.slug);
  if (t.type === 'ci-action') {
    if (!existsSync(join(dir, 'action.yml'))) bad('a ci-action needs action.yml');
  } else if (!hasPluginComponents(root, rec.slug)) {
    bad('a plugin tool needs at least one of skills/, agents/, commands/, hooks/hooks.json or .mcp.json');
  }
  return out;
}

const LISTING_KEYS = ['slug', 'name', 'goal', 'type', 'job', 'agents', 'repo', 'keywords'];

export function validateListing(rec: Rec<Listing>, goalSlugs: Set<string>, toolSlugs: Set<string>): Finding[] {
  const out: Finding[] = [];
  const bad = (message: string) => out.push({ gate: 'schema', path: rec.file, message });
  if (rec.error) return [{ gate: 'schema', path: rec.file, message: rec.error }];
  const l = rec.data;
  for (const k of Object.keys(l)) if (!LISTING_KEYS.includes(k)) bad(`unknown key "${k}"`);
  if (l.slug !== rec.slug) bad(`slug must match the file name ("${rec.slug}")`);
  if (!SLUG.test(rec.slug)) bad('file name must be a kebab-case slug');
  if (goalSlugs.has(rec.slug) || toolSlugs.has(rec.slug)) bad(`slug "${rec.slug}" is already used by a goal or a tool`);
  if (!isStr(l.name) || l.name.length < 3 || l.name.length > 40) bad('name is required, 3–40 characters');
  if (!isStr(l.goal) || !goalSlugs.has(l.goal)) bad(`goal must be one of the goals in goals/ (got "${String(l.goal)}")`);
  if (!LISTING_TYPES.includes(l.type as never)) bad(`type must be one of ${LISTING_TYPES.join(', ')}`);
  if (!isStr(l.job) || l.job.length < 40 || l.job.length > 160 || !l.job.endsWith('.') || /\n/.test(l.job))
    bad('job is required: one sentence, 40–160 characters, ending with a period');
  if (!Array.isArray(l.agents) || l.agents.length === 0 || !l.agents.every((a) => AGENTS.includes(a as never))) bad(`agents must list ${AGENTS.join(' and/or ')}`);
  if (!isStr(l.repo) || !/^[\w.-]+\/[\w.-]+$/.test(l.repo)) bad('repo must be a public GitHub repository, as owner/name');
  if (!isStrList(l.keywords) || l.keywords.length < 1 || l.keywords.length > 10) bad('keywords must list 1–10 keywords');
  return out;
}

export function checkSchema(root: string, goals: Rec<Goal>[], tools: Rec<Tool>[], listings: Rec<Listing>[] = []): Finding[] {
  const out: Finding[] = [];
  const goalSlugs = new Set(goals.map((g) => g.slug));
  const toolSlugs = new Set(tools.map((t) => t.slug));
  if (goals.length === 0) out.push({ gate: 'schema', path: 'goals/', message: 'at least one goal is required' });
  for (const g of goals) out.push(...validateGoal(g));
  const orders = goals.map((g) => g.data.order).filter((o) => o !== undefined);
  if (new Set(orders).size !== orders.length) out.push({ gate: 'schema', path: 'goals/', message: 'goal order values must be unique' });
  for (const t of tools) out.push(...validateTool(root, t, goalSlugs, toolSlugs));
  for (const l of listings) out.push(...validateListing(l, goalSlugs, toolSlugs));
  const starters = tools.filter((t) => t.data.start_here === true);
  if (starters.length > MAX_START_HERE)
    out.push({ gate: 'schema', path: 'tools/', message: `at most ${MAX_START_HERE} tools can be start_here (found ${starters.length})` });
  const names = [...tools, ...listings].map((t) => String(t.data.name ?? '').toLowerCase());
  if (new Set(names).size !== names.length) out.push({ gate: 'schema', path: 'tools/', message: 'tool names must be unique' });
  return out;
}
