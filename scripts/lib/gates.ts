// Every CI gate, as pure functions over a repo root. `checkRepo` runs them all;
// tests/gates.test.ts proves each gate catches a deliberately broken tool.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generatedFiles } from './generate.ts';
import { fileSize, loadGoals, loadListings, loadTools, readmeParts, walk, type Rec, type Tool } from './model.ts';
import { checkSchema, type Finding } from './schema.ts';

export type { Finding };

// --- README layout -------------------------------------------------------------

export const README_HEADINGS = [
  'Example output',
  'Install',
  'Use',
  'Configuration',
  'Rolling it out to a team',
  "What it doesn't do",
  'Compatibility',
];
export const MAX_README_LINES = 400;

export function checkReadme(root: string, rec: Rec<Tool>): Finding[] {
  const path = `tools/${rec.slug}/README.md`;
  const bad = (message: string): Finding => ({ gate: 'readme', path, message });
  const full = join(root, path);
  if (!existsSync(full)) return [bad('missing README.md')];
  const lines = readFileSync(full, 'utf8').split('\n');
  const out: Finding[] = [];
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  if (nonEmpty[0] !== `# ${rec.data.name}`) out.push(bad(`must start with "# ${rec.data.name}"`));
  if (nonEmpty[1] !== rec.data.job) out.push(bad('the first paragraph must be the job sentence from tool.yaml, word for word'));
  const answerWords = readmeParts(root, rec.slug).answer.split(/\s+/).filter(Boolean).length;
  if (answerWords < 40 || answerWords > 80) out.push(bad(`the paragraph after the job is the short answer: 40–80 words (has ${answerWords})`));
  const h2 = lines.filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim());
  let at = -1;
  for (const want of README_HEADINGS) {
    const i = h2.indexOf(want, at + 1);
    if (i === -1) out.push(bad(`missing or out-of-order section "## ${want}"`));
    else at = i;
  }
  const changelog = join(root, `tools/${rec.slug}/CHANGELOG.md`);
  if (!existsSync(changelog)) out.push({ gate: 'readme', path: `tools/${rec.slug}/CHANGELOG.md`, message: 'missing CHANGELOG.md' });
  else if (!readFileSync(changelog, 'utf8').includes(`## ${rec.data.version}`))
    out.push({ gate: 'readme', path: `tools/${rec.slug}/CHANGELOG.md`, message: `no "## ${rec.data.version}" entry for the current version` });
  return out;
}

// --- Size limits ---------------------------------------------------------------

export const LIMITS = { folderBytes: 512 * 1024, fileBytes: 200 * 1024, promptLines: 500 };

export function checkSize(root: string, slug: string): Finding[] {
  const dir = join(root, 'tools', slug);
  const out: Finding[] = [];
  let total = 0;
  for (const f of walk(dir)) {
    if (f.startsWith('demo/')) continue;
    const size = fileSize(join(dir, f));
    total += size;
    const path = `tools/${slug}/${f}`;
    if (size > LIMITS.fileBytes) out.push({ gate: 'size', path, message: `file is ${Math.round(size / 1024)} KB; limit ${LIMITS.fileBytes / 1024} KB` });
    const isPrompt = /(^|\/)SKILL\.md$/.test(f) || /^agents\/[^/]+\.md$/.test(f) || /^commands\/[^/]+\.md$/.test(f);
    if (isPrompt) {
      const n = readFileSync(join(dir, f), 'utf8').split('\n').length;
      if (n > LIMITS.promptLines) out.push({ gate: 'size', path, message: `${n} lines; skills, agents and commands load into context, limit ${LIMITS.promptLines}` });
    }
    if (f === 'README.md') {
      const n = readFileSync(join(dir, f), 'utf8').split('\n').length;
      if (n > MAX_README_LINES) out.push({ gate: 'size', path, message: `${n} lines; limit ${MAX_README_LINES}` });
    }
  }
  if (total > LIMITS.folderBytes) out.push({ gate: 'size', path: `tools/${slug}/`, message: `folder is ${Math.round(total / 1024)} KB without demo/; limit ${LIMITS.folderBytes / 1024} KB` });
  return out;
}

// --- Static scan: network, telemetry, remote code --------------------------------

const CODE = /\.(m?js|cjs|ts|mts|sh|bash|py|json|ya?ml)$/;
const SKIP = /^(tests|fixtures|demo)\//;
/** An escape hatch for a line that only looks dangerous; the reason is required and is reviewed. */
export const ALLOW = /toolkit-scan:\s*allow\b(.*)$/;

const NETWORK: [RegExp, string][] = [
  [/\bfetch\s*\(/, 'fetch()'],
  [/\bXMLHttpRequest\b|\bWebSocket\s*\(/, 'browser network API'],
  [/(['"])(node:)?(https?|net|dgram|tls|http2)\1/, 'Node network module'],
  [/\b(curl|wget)\s/, 'curl or wget'],
  [/\b(urllib|requests|httpx|aiohttp|socket)\b\s*[.(]/, 'Python network call'],
];
const TELEMETRY: [RegExp, string][] = [
  [/\b(telemetry|posthog|mixpanel|amplitude|segment\.io|sentry|datadog|google-analytics|gtag)\b/i, 'telemetry or analytics'],
];
const REMOTE_CODE: [RegExp, string][] = [
  [/\beval\s*\(/, 'eval()'],
  [/\bnew\s+Function\s*\(/, 'new Function()'],
  [/\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b/, 'piping a download into a shell'],
  [/\bnpx\s+(-y|--yes)\b/, 'npx --yes (installs code at runtime)'],
  [/\b(npm|pnpm|yarn)\s+(i|install|add)\b|\bpip3?\s+install\b/, 'installing packages at runtime'],
  [/<script[^>]+src=["']https?:/, 'remote script'],
];

export function checkScan(root: string, rec: Rec<Tool>): Finding[] {
  const dir = join(root, 'tools', rec.slug);
  const out: Finding[] = [];
  const offline = rec.data.network === 'none';
  for (const f of walk(dir)) {
    if (SKIP.test(f) || !CODE.test(f) || f === '.claude-plugin/plugin.json') continue;
    const lines = readFileSync(join(dir, f), 'utf8').split('\n');
    lines.forEach((line, i) => {
      const path = `tools/${rec.slug}/${f}:${i + 1}`;
      const allow = line.match(ALLOW);
      if (allow) {
        if (allow[1].replace(/[-–—:*/#\s]/g, '').length < 10) out.push({ gate: 'scan', path, message: 'toolkit-scan: allow needs a reason' });
        return;
      }
      const rules = [...(offline ? NETWORK : []), ...TELEMETRY, ...REMOTE_CODE];
      for (const [re, what] of rules) {
        if (re.test(line)) {
          const why = NETWORK.some(([r]) => r === re) ? ' (tool.yaml says network: none)' : '';
          out.push({ gate: 'scan', path, message: `${what}${why}` });
        }
      }
    });
  }
  return out;
}

// --- Secrets ---------------------------------------------------------------------

const SECRETS: [RegExp, string][] = [
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}\b/, 'GitHub token'],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/, 'Anthropic API key'],
  [/\bsk-(proj-)?[A-Za-z0-9]{32,}\b/, 'OpenAI API key'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY( BLOCK)?-----/, 'private key'],
];

export function checkSecrets(root: string, dirs = ['tools', 'templates', 'goals', 'docs', 'scripts']): Finding[] {
  const out: Finding[] = [];
  for (const d of dirs) {
    for (const f of walk(join(root, d))) {
      if (/\.(png|jpe?g|gif|webp|zip|gz)$/i.test(f)) continue;
      const lines = readFileSync(join(root, d, f), 'utf8').split('\n');
      lines.forEach((line, i) => {
        for (const [re, what] of SECRETS) if (re.test(line)) out.push({ gate: 'secrets', path: `${d}/${f}:${i + 1}`, message: `looks like a ${what}` });
      });
    }
  }
  return out;
}

// --- Generated files ---------------------------------------------------------------

export function checkGenerated(root: string, files: Map<string, string>): Finding[] {
  const out: Finding[] = [];
  for (const [path, want] of files) {
    const full = join(root, path);
    const have = existsSync(full) ? readFileSync(full, 'utf8') : null;
    if (have !== want) out.push({ gate: 'generated', path, message: have === null ? 'missing; run npm run build' : 'out of date; run npm run build' });
  }
  return out;
}

// --- All gates -------------------------------------------------------------------------

export function checkRepo(root: string): Finding[] {
  const goals = loadGoals(root);
  const tools = loadTools(root);
  const listings = loadListings(root);
  const schema = checkSchema(root, goals, tools, listings);
  const out: Finding[] = [...schema];
  for (const t of tools) {
    if (t.error) continue;
    out.push(...checkReadme(root, t), ...checkSize(root, t.slug), ...checkScan(root, t));
  }
  out.push(...checkSecrets(root));
  // A failure no code change can fix, so a dry run of the build run can prove it gives up cleanly.
  if (process.env.TOOLKIT_PLANT_FAILURE === '1') out.push({ gate: 'planted', path: '.', message: 'planted failure for a dry run; no change to the repository can fix it' });
  if (schema.length === 0) {
    try {
      out.push(...checkGenerated(root, generatedFiles(root, goals, tools, listings)));
    } catch (e) {
      out.push({ gate: 'generated', path: 'README.md', message: (e as Error).message });
    }
  }
  return out;
}

export function formatFindings(findings: Finding[]): string {
  return findings.map((f) => `✗ [${f.gate}] ${f.path}: ${f.message}`).join('\n');
}
