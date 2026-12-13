#!/usr/bin/env node
// Agent spend report: token usage by repository, kind of task and model, from the session logs
// Claude Code and Codex keep on this machine, with an optional budget warning.
// Usage: node report.mjs [--days N | --month YYYY-MM] [--budget AMOUNT] [--prices FILE] [--json]
//                        [--claude-dir DIR] [--codex-dir DIR]
// Reads local files only. Prompts are read to classify each session and are never printed.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const DAY = 86400000;
const KINDS = ['input', 'cacheWrite', 'cacheRead', 'output'];

/** Every *.jsonl file under dir, recursively. */
function jsonlFiles(dir) {
  const out = [];
  const visit = (d) => {
    let entries;
    try { entries = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) visit(p);
      else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(p);
    }
  };
  visit(dir);
  return out.sort();
}

function* lines(file) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { yield JSON.parse(line); } catch { /* a partly written or foreign line */ }
  }
}

/** The text a person typed, or null for tool results, commands and injected context. */
function promptText(content) {
  const text = typeof content === 'string' ? content
    : Array.isArray(content) ? content.filter((c) => c?.type === 'text' || c?.type === 'input_text').map((c) => c.text).join('\n') : '';
  const t = (text ?? '').trim();
  if (!t || t.startsWith('<') || t.startsWith('Caveat:')) return null;
  return t;
}

function session(sessions, id, agent) {
  if (!sessions.has(id)) sessions.set(id, { id, agent, cwd: null, repo: null, prompt: null, promptAt: Infinity });
  return sessions.get(id);
}

/** Claude Code: ~/.claude/projects/<project>/<session>.jsonl, plus subagent logs beside them. */
export function loadClaude(dir) {
  const records = [];
  const sessions = new Map();
  const seen = new Set();
  for (const file of jsonlFiles(dir)) {
    for (const e of lines(file)) {
      if (!e?.sessionId || (e.type !== 'user' && e.type !== 'assistant')) continue;
      const s = session(sessions, `claude-code:${e.sessionId}`, 'Claude Code');
      if (e.cwd && !e.isSidechain) s.cwd ??= e.cwd;
      const ts = Date.parse(e.timestamp);
      if (e.type === 'user') {
        const p = !e.isSidechain && !e.isMeta ? promptText(e.message?.content) : null;
        if (p && ts < s.promptAt) Object.assign(s, { prompt: p, promptAt: ts });
        continue;
      }
      const u = e.message?.usage;
      const model = e.message?.model;
      if (!u || !model || model === '<synthetic>') continue;
      // One API response is logged once per content block, each with the same usage.
      const key = `${e.message.id}:${e.requestId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      s.cwd ??= e.cwd;
      records.push({
        agent: 'Claude Code', session: s.id, ts, model,
        input: u.input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0,
        cacheRead: u.cache_read_input_tokens ?? 0, output: u.output_tokens ?? 0,
      });
    }
  }
  return { records, sessions };
}

/** Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl, one session per file, cumulative counts. */
export function loadCodex(dir) {
  const records = [];
  const sessions = new Map();
  for (const file of jsonlFiles(dir)) {
    let s = null;
    let model = 'unknown';
    let prev = { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0 };
    for (const e of lines(file)) {
      const p = e?.payload;
      if (!p) continue;
      if (e.type === 'session_meta') {
        s = session(sessions, `codex:${p.id ?? basename(file)}`, 'Codex');
        s.cwd = p.cwd ?? null;
        const url = p.git?.repository_url;
        if (url) s.repo = basename(url.replace(/[/:]+$/, '')).replace(/\.git$/, '') || null;
        continue;
      }
      s ??= session(sessions, `codex:${basename(file)}`, 'Codex');
      const ts = Date.parse(e.timestamp);
      if (e.type === 'turn_context') {
        if (p.model) model = p.model;
        s.cwd ??= p.cwd ?? null;
      } else if (e.type === 'event_msg' && p.type === 'user_message') {
        const text = promptText(p.message);
        if (text && ts < s.promptAt) Object.assign(s, { prompt: text, promptAt: ts });
      } else if (e.type === 'event_msg' && p.type === 'token_count' && p.info?.total_token_usage) {
        const cur = p.info.total_token_usage;
        const d = (k) => (cur[k] ?? 0) - (prev[k] ?? 0);
        // A count that went down started over (a resumed or compacted session).
        const restarted = d('input_tokens') < 0 || d('output_tokens') < 0 || d('cached_input_tokens') < 0;
        const inTok = restarted ? cur.input_tokens ?? 0 : d('input_tokens');
        const cached = restarted ? cur.cached_input_tokens ?? 0 : d('cached_input_tokens');
        const outTok = restarted ? cur.output_tokens ?? 0 : d('output_tokens');
        prev = cur;
        if (inTok + outTok === 0) continue;
        records.push({ agent: 'Codex', session: s.id, ts, model, input: inTok - cached, cacheWrite: 0, cacheRead: cached, output: outTok });
      }
    }
  }
  return { records, sessions };
}

const RULES = [
  ['Code review', /\breview\b|\bpull request\b|\bPR\s*#?\d+/i],
  ['Bug fix', /\b(fix\w*|bugs?|broken|errors?|fail\w*|crash\w*|regressions?|debug\w*|exceptions?)\b/i],
  ['Refactor or migration', /\b(refactor\w*|clean\s?up|rename|simplify|migrat\w*|upgrade|moderni[sz]e|port)\b/i],
  ['Tests', /\b(tests?|testing|coverage|specs?)\b/i],
  ['Docs', /\b(docs?|documentation|readme|changelog|docstrings?|comments?)\b/i],
  ['Feature', /\b(add|implement|build|create|support|new|feature|make)\b/i],
  ['Question or exploration', /\?\s*$|^(what|why|how|where|which|who|explain|show me|find|summari[sz]e|walk me)\b/i],
];

/** The kind of task a session was started for, from its first prompt. */
export function classify(prompt) {
  if (!prompt) return 'Other';
  const head = prompt.slice(0, 500);
  return RULES.find(([, re]) => re.test(head))?.[0] ?? 'Other';
}

/** The repository a working directory belongs to: the git root's folder name, else the folder name. */
export function repoOf(cwd) {
  if (!cwd) return '(unknown)';
  for (let d = cwd; ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return basename(d) || d;
    if (dirname(d) === d) break;
  }
  return basename(cwd) || cwd;
}

export function parseAmount(s) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*([kmb])?\s*$/i.exec(String(s ?? ''));
  if (!m) return NaN;
  return Math.round(Number(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2]?.toLowerCase()] ?? 1) * 100) / 100;
}

export function formatTokens(n) {
  for (const [v, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (n >= v) return `${(n / v).toFixed(1)}${u}`;
  return String(Math.round(n));
}

const day = (t) => new Date(t).toISOString().slice(0, 10);
const tokens = (r) => r.input + r.cacheWrite + r.cacheRead + r.output;

function priceOf(prices, model) {
  if (!prices?.models) return null;
  const key = Object.keys(prices.models).filter((k) => model.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  return key ? prices.models[key] : null;
}

function costOf(prices, r) {
  const p = priceOf(prices, r.model);
  if (!p) return 0;
  return (r.input * (p.input ?? 0) + r.cacheWrite * (p.cache_write ?? p.input ?? 0) + r.cacheRead * (p.cache_read ?? 0) + r.output * (p.output ?? 0)) / 1e6;
}

/**
 * Sum usage over a window: the last `days` days, or a calendar `month` (YYYY-MM).
 * `budget` is in tokens, or in the price file's currency when `prices` is given.
 */
export function analyze({ claudeDir, codexDir, days = 30, month, budget, prices, now = Date.now() }) {
  const claude = loadClaude(claudeDir);
  const codex = loadCodex(codexDir);
  const sessions = new Map([...claude.sessions, ...codex.sessions]);
  let start, end, monthEnd = null;
  if (month) {
    const [y, m] = month.split('-').map(Number);
    start = Date.UTC(y, m - 1, 1);
    monthEnd = Date.UTC(y, m, 1);
    end = Math.min(monthEnd, now);
  } else {
    end = now;
    start = now - days * DAY;
  }
  const inWindow = [...claude.records, ...codex.records].filter((r) => r.ts >= start && r.ts < end);
  const priced = !!prices;
  const sum = (rs) => {
    const t = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, tokens: 0, cost: 0 };
    for (const r of rs) {
      for (const k of KINDS) t[k] += r[k];
      t.tokens += tokens(r);
      if (priced) t.cost += costOf(prices, r);
    }
    return t;
  };
  const total = sum(inWindow);
  const amount = (t) => (priced ? t.cost : t.tokens);
  const group = (keyOf) => {
    const m = new Map();
    for (const r of inWindow) {
      const k = keyOf(r);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
    return [...m].map(([name, rs]) => {
      const t = sum(rs);
      return { name, sessions: new Set(rs.map((r) => r.session)).size, ...t, share: total.tokens ? t.tokens / total.tokens : 0 };
    }).sort((a, b) => amount(b) - amount(a) || b.tokens - a.tokens || a.name.localeCompare(b.name));
  };
  const info = (r) => sessions.get(r.session);
  const by_repo = group((r) => info(r).repo ?? repoOf(info(r).cwd));
  const result = {
    from: day(start), to: day(month ? end - 1 : end),
    sessions: new Set(inWindow.map((r) => r.session)).size,
    total, priced, currency: priced ? prices.currency ?? 'USD' : null,
    by_agent: group((r) => r.agent),
    by_repo,
    by_task: group((r) => classify(info(r).prompt)),
    by_model: group((r) => r.model),
    unpriced: priced ? [...new Set(inWindow.map((r) => r.model))].filter((m) => !priceOf(prices, m)).sort() : [],
    budget: null,
  };
  if (budget) {
    const used = amount(total);
    const elapsed = end - start;
    const projected = monthEnd && now < monthEnd && elapsed > 0 ? used / elapsed * (monthEnd - start) : null;
    const pct = Math.round(used / budget * 100);
    const status = used > budget ? 'over' : pct >= 80 || (projected ?? 0) > budget ? 'warning' : 'ok';
    result.budget = {
      amount: budget, unit: priced ? result.currency : 'tokens', used, used_pct: pct, status,
      projected: projected === null ? null : priced ? Math.round(projected * 100) / 100 : Math.round(projected),
      largest: by_repo[0] ? { name: by_repo[0].name, share: by_repo[0].share } : null,
    };
  }
  return result;
}

const pct = (x) => `${Math.round(x * 100)}%`;

export function report(a) {
  const money = (n) => `${n.toFixed(2)} ${a.currency}`;
  const fmt = (n, unit) => (unit === 'tokens' ? formatTokens(n) : money(n));
  const repos = a.by_repo.length;
  const agents = a.by_agent.map((g) => `${g.name} ${formatTokens(g.tokens)}`).join(', ');
  const out = [
    `# Agent spend: ${a.from} → ${a.to}`,
    '',
    `${formatTokens(a.total.tokens)} tokens in ${a.sessions} session${a.sessions === 1 ? '' : 's'} across ${repos} repositor${repos === 1 ? 'y' : 'ies'}${agents ? ` (${agents})` : ''}.` +
      (a.priced ? ` Estimated cost: ${money(a.total.cost)}.` : ''),
  ];
  const b = a.budget;
  if (b) {
    const what = b.unit === 'tokens' ? `${formatTokens(b.amount)}-token budget` : `${money(b.amount)} budget`;
    const lead = b.status === 'over' ? '⚠ Over budget' : b.status === 'warning' ? '⚠ Budget warning' : 'Budget';
    let line = `${lead}: ${b.used_pct}% of the ${what} is used (${fmt(b.used, b.unit)}).`;
    if (b.status !== 'ok' && b.largest) line += ` The largest share is ${b.largest.name} (${pct(b.largest.share)}).`;
    if (b.projected !== null) line += ` At this pace the month ends near ${fmt(b.projected, b.unit)}${b.unit === 'tokens' ? ' tokens' : ''}, ${b.projected > b.amount ? 'over' : 'within'} the budget.`;
    out.push('', line);
  }
  const cost = a.priced ? [`Cost (${a.currency})`] : [];
  const costCell = (g) => (a.priced ? [g.cost.toFixed(2)] : []);
  const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)];
  const f = formatTokens;
  out.push('', '## By repository', '', ...table(
    ['Repository', 'Sessions', 'Input', 'Cache write', 'Cache read', 'Output', 'Total', 'Share', ...cost],
    a.by_repo.map((g) => [g.name, g.sessions, f(g.input), f(g.cacheWrite), f(g.cacheRead), f(g.output), f(g.tokens), pct(g.share), ...costCell(g)]),
  ));
  out.push('', '## By kind of task', '', ...table(
    ['Task', 'Sessions', 'Total', 'Share', 'Per session', ...cost],
    a.by_task.map((g) => [g.name, g.sessions, f(g.tokens), pct(g.share), f(g.tokens / g.sessions), ...costCell(g)]),
  ));
  out.push('', '## By model', '', ...table(
    ['Model', 'Total', 'Share', ...cost],
    a.by_model.map((g) => [g.name, f(g.tokens), pct(g.share), ...costCell(g)]),
  ));
  out.push('', 'Tokens include cache reads and writes. Task kinds come from each session\'s first prompt; subagent work counts toward the session that started it.');
  if (a.unpriced.length) out.push(`No price for ${a.unpriced.join(', ')}: their cost is not counted.`);
  return out.join('\n');
}

function main(argv) {
  const opt = { days: 30 };
  let json = false;
  const fail = (msg) => { process.stderr.write(`${msg}\n`); process.exit(2); };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => argv[++i] ?? fail(`${a} needs a value`);
    if (a === '--json') json = true;
    else if (a === '--days') { opt.days = Number(val()); if (!(opt.days > 0)) fail('--days must be a positive number'); }
    else if (a === '--month') { opt.month = val(); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(opt.month)) fail('--month must be YYYY-MM'); }
    else if (a === '--budget') { opt.budget = parseAmount(val()); if (!(opt.budget > 0)) fail('--budget must be a number such as 400M (tokens) or 250 (with --prices, in its currency)'); }
    else if (a === '--prices') {
      const file = val();
      try { opt.prices = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { fail(`--prices: can't read ${file}: ${e.message}`); }
      if (typeof opt.prices?.models !== 'object') fail('--prices: the file needs a "models" object');
    }
    else if (a === '--claude-dir') opt.claudeDir = val();
    else if (a === '--codex-dir') opt.codexDir = val();
    else if (a === '--now') opt.now = Date.parse(val());
    else fail(`unknown option ${a}`);
  }
  const claudeHome = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
  opt.claudeDir ??= join(claudeHome, 'projects');
  opt.codexDir ??= join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'sessions');
  const found = [opt.claudeDir, opt.codexDir].filter((d) => existsSync(d) && statSync(d).isDirectory());
  if (!found.length) {
    process.stderr.write(`No agent session logs found in ${opt.claudeDir} or ${opt.codexDir}. Point to them with --claude-dir or --codex-dir.\n`);
    process.exit(1);
  }
  const a = analyze(opt);
  console.log(json ? JSON.stringify(a, null, 2) : report(a));
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
