// The backlog: one ranked list of what the builder could do next, each item with its reason.
// Deterministic: the same input always gives the same list. Runs under plain Node.
import { createHash } from 'node:crypto';

export type BacklogInput = {
  today: string;
  goals: { slug: string; order: number; title: string; priority: 'pin' | 'normal' | 'paused' }[];
  tools: { slug: string; name: string; goal: string; type: string; agents: string[]; status: string }[];
  /** Tool ideas not built yet (.toolkit/candidates.yaml). */
  candidates: { slug: string; goal: string; type: string; name: string; job: string }[];
  /** Lines from IDEAS.md, as written. */
  ideas: string[];
  /** Items the builder gave up on (.toolkit/parked.yaml). */
  parked: { id: string; date: string; reason: string }[];
  signals: {
    demand: Record<string, { items: number; terms: string[] }>;
    ranks: Record<string, number>;
    agents: Record<string, { latest: string | null; changes: string[] }>;
    bugs: { number: number; tool: string | null }[];
  };
};

export type Item = {
  id: string;
  kind: 'fix' | 'bug' | 'new' | 'new-in' | 'idea' | 'agent-release' | 'improve';
  score: number;
  reason: string;
  tool?: string;
  goal?: string;
  candidate?: BacklogInput['candidates'][number];
  idea?: string;
  changes?: string[];
};

export const PARK_DAYS = 28;
// Codex has no plugin subagents, so a subagent tool is Claude Code only by design.
const CODEX_FORMATS = new Set(['skill', 'hooks', 'plugin', 'mcp', 'eval-kit']);

/** IDEAS.md lines after the header paragraph, list markers stripped. */
export function ideaLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !/^One idea per line/.test(l))
    .map((l) => l.replace(/^[-*]\s+/, ''))
    .filter(Boolean);
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 8);

export function backlog(input: BacklogInput): Item[] {
  const { signals } = input;
  const goals = [...input.goals].sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  const tools = [...input.tools].sort((a, b) => a.slug.localeCompare(b.slug));
  const current = tools.filter((t) => t.status !== 'superseded');
  const items: Item[] = [];

  // 1. Tools marked Needs update, then open bug reports.
  for (const t of current.filter((t) => t.status === 'needs-update'))
    items.push({ id: `fix:${t.slug}`, kind: 'fix', score: 1000, tool: t.slug, reason: `${t.name} is marked Needs update: make it pass its checks again` });
  for (const b of signals.bugs)
    items.push({ id: `bug:${b.number}`, kind: 'bug', score: 900, ...(b.tool ? { tool: b.tool } : {}), reason: `Open bug report #${b.number}${b.tool ? ` on ${b.tool}` : ''}: reproduce it with a test, then fix` });

  // 2. New tools. Pinned goals first; paused goals never get new tools.
  const toolCount = (g: string) => current.filter((t) => t.goal === g).length;
  const candidates = [...input.candidates].sort((a, b) => a.slug.localeCompare(b.slug));
  for (const g of goals) {
    if (g.priority === 'paused') continue;
    const demand = signals.demand[g.slug]?.items ?? 0;
    const mine = candidates.filter((c) => c.goal === g.slug && !tools.some((t) => t.slug === c.slug));
    const pinned = g.priority === 'pin';
    const score = pinned ? 800 : Math.max(0, 400 + Math.min(demand, 10) * 20 - toolCount(g.slug) * 60);
    const why = pinned ? `goal ${g.slug} is pinned` : `goal ${g.slug}: ${demand} recent site item(s) on it, ${toolCount(g.slug)} tool(s) so far`;
    if (mine.length) mine.forEach((c, i) => items.push({ id: `new:${c.slug}`, kind: 'new', score: score - i, goal: g.slug, candidate: c, reason: `New tool ${c.name} (${why})` }));
    else if (pinned || (demand > 0 && toolCount(g.slug) === 0))
      items.push({ id: `new-in:${g.slug}`, kind: 'new-in', score: score - 50, goal: g.slug, reason: `Design a new tool for ${g.slug} (${why}; no candidate yet)` });
  }

  // 3. Luciano's ideas.
  for (const idea of input.ideas) items.push({ id: `idea:${hash(idea)}`, kind: 'idea', score: 700, idea, reason: 'A line in IDEAS.md: turn it into a candidate or a goal change, then clear the line' });

  // 4. Agent releases that touch tool formats.
  for (const [agent, a] of Object.entries(signals.agents).sort(([x], [y]) => x.localeCompare(y)))
    if (a.changes.length) items.push({ id: `agent-release:${agent}:${a.latest}`, kind: 'agent-release', score: 650, changes: a.changes, reason: `${agent} ${a.latest} changed tool formats: check the affected tools still work, and whether any is now superseded` });

  // 5. Improvements, less-used tools first.
  const ranked = Object.keys(signals.ranks).length;
  for (const t of current.filter((t) => t.status === 'active')) {
    const rank = signals.ranks[t.slug];
    const lessUsed = rank ? (ranked > 1 ? (rank - 1) / (ranked - 1) : 0) : 1;
    const gaps = CODEX_FORMATS.has(t.type) && !t.agents.includes('codex') ? ['add Codex support'] : [];
    items.push({
      id: `improve:${t.slug}`,
      kind: 'improve',
      score: Math.round(200 + lessUsed * 100 + gaps.length * 30),
      tool: t.slug,
      reason: `Improve ${t.name} (${rank ? `popularity rank ${rank}` : 'no popularity rank yet'}${gaps.length ? `; ${gaps.join(', ')}` : ''}): sharper example output, clearer job line, a real demo`,
    });
  }

  const cutoff = new Date(Date.parse(`${input.today}T00:00:00Z`) - PARK_DAYS * 86400000).toISOString().slice(0, 10);
  const parked = new Set(input.parked.filter((p) => p.date > cutoff).map((p) => p.id));
  return items.filter((i) => !parked.has(i.id)).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
