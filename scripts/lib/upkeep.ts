// Upkeep: the monthly keyless checks over every tool, and the verdict. Pure functions here;
// scripts/upkeep.ts runs the checks. Runs under plain Node.

/** External http(s) links in Markdown, outside code blocks, sorted and unique. */
export function extractLinks(md: string): string[] {
  const text = md.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const urls = new Set<string>();
  for (const m of text.matchAll(/https?:\/\/[^\s)<>"'\]]+/g)) urls.add(m[0].replace(/[.,;:]+$/, ''));
  return [...urls].sort();
}

/** Claude model IDs a tool names (claude-<family>-…), sorted and unique. */
export function extractModelIds(text: string): string[] {
  return [...new Set([...text.matchAll(/\bclaude-(?:opus|sonnet|haiku|fable|mythos)-[0-9][\w.-]*\b/g)].map((m) => m[0].replace(/[.-]+$/, '')))].sort();
}

/** Failed lines of an install smoke run, attributed to a tool when the line names one. */
export function smokeFailures(output: string): { tool: string | null; detail: string }[] {
  return output
    .split('\n')
    .filter((l) => l.startsWith('✗'))
    .map((l) => {
      const m = /^✗\s+(claude-code|codex)\s+(\S+)\s*(?:\((.*)\))?/.exec(l);
      return m ? { tool: m[2], detail: `${m[1]}: ${m[3] ?? 'failed'}` } : { tool: null, detail: l.replace(/^✗\s*/, '') };
    });
}

export type Finding = { tool: string | null; check: 'tests' | 'smoke' | 'link' | 'model' | 'bug'; detail: string };

export function upkeepVerdict(input: {
  tests: Record<string, boolean>;
  smoke: { tool: string | null; detail: string }[];
  links: { tool: string | null; url: string; status: number }[];
  models: Record<string, string[]>;
  /** Current model IDs from the published model list, or null when it couldn't be read. */
  knownModels: Set<string> | null;
  bugs: { number: number; tool: string | null }[];
}): { green: boolean; findings: Finding[] } {
  const findings: Finding[] = [];
  for (const [tool, ok] of Object.entries(input.tests)) if (!ok) findings.push({ tool, check: 'tests', detail: 'its tests fail' });
  for (const s of input.smoke) findings.push({ tool: s.tool, check: 'smoke', detail: s.detail });
  // 401, 403 and 429 come from sites that refuse automated checks, not from dead pages.
  for (const l of input.links) if (l.status === 0 || (l.status >= 400 && ![401, 403, 429].includes(l.status))) findings.push({ tool: l.tool, check: 'link', detail: `${l.url} ${l.status ? `returns ${l.status}` : 'does not answer'}` });
  if (input.knownModels) for (const [tool, ids] of Object.entries(input.models)) for (const id of ids) if (!input.knownModels.has(id)) findings.push({ tool, check: 'model', detail: `${id} is not a current model ID` });
  for (const b of input.bugs) findings.push({ tool: b.tool, check: 'bug', detail: `open bug report #${b.number}` });
  const order = ['tests', 'smoke', 'link', 'model', 'bug'];
  findings.sort((a, b) => (a.tool ?? '').localeCompare(b.tool ?? '') || order.indexOf(a.check) - order.indexOf(b.check) || a.detail.localeCompare(b.detail));
  // Bug reports are work for the run, not a compatibility failure: they don't hold back verified dates.
  return { green: findings.every((f) => f.check === 'bug'), findings };
}

/** tool.yaml text with `verified:` set to the date, for active tools only. */
export function setVerified(yaml: string, date: string): string {
  if (!/^status:\s*active\s*$/m.test(yaml)) return yaml;
  return yaml.replace(/^verified:.*$/m, `verified: ${date}`);
}
