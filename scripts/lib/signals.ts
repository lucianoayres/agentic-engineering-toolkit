// Signals: the small file the builder reads instead of the site archive (.toolkit/signals.json).
// Pure functions here; scripts/signals.ts fetches the inputs. Runs under plain Node.

export type FeedItem = { title: string; description: string; categories: string[]; date: string };

const unescape = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
const tag = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => unescape(m[1]));

/** Items of an RSS feed: title, description, categories and date (YYYY-MM-DD). */
export function parseFeed(xml: string): FeedItem[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const pub = tag(item, 'pubDate')[0];
    const d = pub ? new Date(pub) : null;
    return {
      title: tag(item, 'title')[0] ?? '',
      description: tag(item, 'description')[0] ?? '',
      categories: tag(item, 'category'),
      date: d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '',
    };
  });
}

export const DEMAND_DAYS = 60;

/** Per goal: how many recent feed items mention one of its keywords, and which terms matched. */
export function goalDemand(items: FeedItem[], goals: { slug: string; keywords?: string[] }[], today: string) {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - DEMAND_DAYS * 86400000).toISOString().slice(0, 10);
  const recent = items.filter((i) => i.date && i.date >= from && i.date <= today);
  const out: Record<string, { items: number; terms: string[] }> = {};
  for (const g of goals) {
    const terms = new Set<string>();
    let count = 0;
    for (const i of recent) {
      const text = `${i.title} ${i.description} ${i.categories.join(' ')}`.toLowerCase();
      const hit = (g.keywords ?? []).filter((k) => new RegExp(`\\b${k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text));
      if (hit.length) count++;
      hit.forEach((k) => terms.add(k));
    }
    out[g.slug] = { items: count, terms: [...terms].sort((a, b) => a.localeCompare(b)) };
  }
  return out;
}

const FORMAT_TERMS = /\b(hooks?|skills?|plugins?|subagents?|agents?\b|mcp|marketplace|deprecat\w*|removed?|breaking)/i;
const cmp = (a: string, b: string) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
};

/**
 * From a changelog with "## <version>" headings: the latest version, and the bullet lines added
 * after `seen` that touch tool formats (hooks, skills, plugins, subagents, MCP) or remove things.
 * With nothing seen yet, only the version is recorded.
 */
export function agentChanges(changelog: string, seen: string | null) {
  const sections = [...changelog.matchAll(/^##\s+v?(\d+\.\d+\.\d+)\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/gm)].map((m) => ({ version: m[1], body: m[2] }));
  const latest = sections.map((s) => s.version).sort(cmp).at(-1) ?? seen ?? null;
  const changes: string[] = [];
  if (seen) {
    for (const s of sections.filter((s) => cmp(s.version, seen) > 0).sort((a, b) => cmp(b.version, a.version))) {
      for (const line of s.body.split('\n')) {
        const text = line.replace(/^\s*[-*]\s+/, '').trim();
        if (/^\s*[-*]\s+/.test(line) && FORMAT_TERMS.test(text)) changes.push(`${s.version}: ${text.slice(0, 200)}`);
      }
    }
  }
  return { latest, changes: changes.slice(0, 20) };
}

type Issue = { number: number; title?: string; body?: string | null; labels?: { name: string }[]; pull_request?: unknown };

/**
 * Open bug reports as {number, tool}. The tool comes from the form's "Tool and version" answer and
 * is kept only when it names an existing tool. Issue text is untrusted and is never copied.
 */
export function bugReports(issues: Issue[], toolSlugs: Set<string>): { number: number; tool: string | null }[] {
  return issues
    .filter((i) => !i.pull_request && (i.labels ?? []).some((l) => l.name === 'bug'))
    .map((i) => {
      const answer = /###\s*Tool and version\s*\n+([^\n]*)/.exec(i.body ?? '')?.[1] ?? '';
      const slug = answer.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      return { number: i.number, tool: toolSlugs.has(slug) ? slug : null };
    })
    .sort((a, b) => a.number - b.number);
}

/** The same items from the site's llms.txt ("- [Title](url): Month D, YYYY. Description"), a fallback for the feed. */
export function parseLlms(text: string): FeedItem[] {
  return [...text.matchAll(/^- \[([^\]]+)\]\((https?:\/\/[^)]+)\):\s*([A-Z][a-z]+ \d{1,2}, \d{4})\.\s*(.*)$/gm)].map(([, title, , date, description]) => {
    const d = new Date(`${date} UTC`);
    return { title, description: description.trim(), categories: [], date: Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10) };
  });
}
