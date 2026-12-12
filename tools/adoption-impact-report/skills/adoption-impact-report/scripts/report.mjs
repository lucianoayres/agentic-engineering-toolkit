#!/usr/bin/env node
// Compares delivery metrics from git history before and after AI adoption.
// Reads only the local repository, unless --github is given (then the GitHub CLI,
// already logged in, fetches merged pull request dates for the same windows).
// Usage: node report.mjs [dir] [--adoption YYYY-MM-DD] [--window DAYS] [--branch REF]
//                        [--github | --prs-file FILE] [--include-bots] [--json]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const DAY = 86400000;
const REWORK_DAYS = 21;
const MIN_SAMPLES = 5;
const BOTS = /dependabot|renovate|github-actions|pre-commit-ci|mergify|semantic-release|greenkeeper|snyk-bot|allcontributors/i;
const AI = /\b(claude|codex|copilot|cursor|gemini|devin|aider|openhands|jules|amp)\b/i;
const NOT_CODE = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|uv\.lock|poetry\.lock|Cargo\.lock|go\.sum|Gemfile\.lock|composer\.lock)$|(^|\/)(dist|build|vendor|node_modules)\/|\.min\.(js|css)$|\.snap$/;
const AGENT_FILES = ['AGENTS.md', 'CLAUDE.md', '.claude', '.codex', '.cursorrules', '.cursor', '.github/copilot-instructions.md', 'GEMINI.md'];

// --- git -----------------------------------------------------------------------

export function git(dir, args) {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 512 * 1024 * 1024 });
}

export function defaultBranch(dir) {
  try {
    return git(dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).trim();
  } catch {
    return 'HEAD';
  }
}

const SEP = '\x1f';
const REC = '\x1e';
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** When AI adoption started: the first agent instructions file added, else the first AI co-authored commit. */
export function detectAdoption(dir, branch) {
  const found = [];
  const added = git(dir, ['log', branch, '--diff-filter=A', '--format=%aI', '--reverse', '--', ...AGENT_FILES]).split('\n').filter(Boolean)[0];
  if (added) {
    const file = git(dir, ['log', branch, '--diff-filter=A', '--format=', '--name-only', '--reverse', '--', ...AGENT_FILES]).split('\n').filter(Boolean)[0];
    found.push({ date: added, source: `first commit adding ${file}` });
  }
  const trailer = git(dir, ['log', branch, '-i', '--grep=^co-authored-by:', '--reverse', `--format=%aI${SEP}%(trailers:key=Co-authored-by,valueonly,separator=%x1d)`])
    .split('\n')
    .map((l) => l.split(SEP))
    .find(([, who]) => (who ?? '').split('\x1d').some((c) => AI.test(c)))?.[0];
  if (trailer) found.push({ date: trailer, source: 'first commit co-authored by an AI agent' });
  // An agent instructions file is a deliberate team decision; a lone co-authored commit may not be.
  return found[0] ? { date: found[0].date.slice(0, 10), source: found[0].source } : null;
}

/** First-parent changes on the branch between two dates, with their line counts and files. */
export function changes(dir, branch, since, until) {
  const fmt = `${REC}%H${SEP}%P${SEP}%an${SEP}%aI${SEP}%cI${SEP}%s${SEP}%(trailers:key=Co-authored-by,valueonly,separator=%x1d)`;
  const out = git(dir, ['log', branch, '--first-parent', '--diff-merges=first-parent', '--numstat', `--format=${fmt}`, `--since=${since}`, `--until=${until}`]);
  const reverts = new Set(git(dir, ['log', branch, '--first-parent', '--format=%H', '--grep=This reverts commit', `--since=${since}`, `--until=${until}`]).split('\n').filter(Boolean));
  return out.split(REC).filter((r) => r.trim()).map((r) => {
    const [head, ...stat] = r.split('\n');
    const [sha, parents, author, authored, committed, subject, coauthors] = head.split(SEP);
    const files = [];
    let lines = 0;
    for (const l of stat) {
      const m = l.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
      if (!m) continue;
      const path = m[3].includes(' => ') ? m[3].replace(/\{([^}]*) => ([^}]*)\}/, '$2').replace(/^.* => /, '') : m[3];
      files.push(path);
      if (!NOT_CODE.test(path) && m[1] !== '-') lines += Number(m[1]) + Number(m[2]);
    }
    return {
      sha,
      parents: parents.split(' ').filter(Boolean),
      author,
      authored: Date.parse(authored),
      committed: Date.parse(committed),
      subject,
      revert: /^Revert\b/.test(subject) || reverts.has(sha),
      ai: AI.test(author) || (coauthors ?? '').split('\x1d').some((c) => AI.test(c)),
      files,
      lines,
    };
  }).sort((a, b) => a.committed - b.committed);
}

/** Every non-merge commit reachable from the branch in the period, with whether an AI agent wrote or co-wrote it. */
export function commits(dir, branch, since, until) {
  return git(dir, ['log', branch, '--no-merges', `--format=%cI${SEP}%an${SEP}%(trailers:key=Co-authored-by,valueonly,separator=%x1d)`, `--since=${since}`, `--until=${until}`])
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [at, author, co] = l.split(SEP);
      return { at: Date.parse(at), author, ai: AI.test(author) || (co ?? '').split('\x1d').some((c) => AI.test(c)) };
    });
}

/** For a merge commit: hours from the first commit on the merged branch to the merge. */
export function mergeCycleHours(dir, c) {
  if (c.parents.length < 2) return null;
  const dates = git(dir, ['log', '--format=%aI', `${c.parents[0]}..${c.parents[1]}`]).split('\n').filter(Boolean).map(Date.parse);
  if (!dates.length) return null;
  return Math.max(0, (c.committed - Math.min(...dates)) / 3600000);
}

/** Merged pull requests from the GitHub CLI (already logged in), or from a saved JSON file. */
export function pullRequests({ dir, file, since, until, base }) {
  let raw;
  if (file) raw = readFileSync(file, 'utf8');
  else {
    const branch = base.replace(/^origin\//, '');
    raw = execFileSync('gh', ['pr', 'list', '--state', 'merged', '--base', branch, '--search', `merged:${since}..${until}`, '--limit', '1000', '--json', 'number,createdAt,mergedAt,additions,deletions'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }
  return JSON.parse(raw).filter((p) => p.mergedAt).map((p) => ({ merged: Date.parse(p.mergedAt), hours: (Date.parse(p.mergedAt) - Date.parse(p.createdAt)) / 3600000 }));
}

// --- Metrics -----------------------------------------------------------------------

export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Metrics for one window. `history` includes the weeks before it, for rework. */
export function metrics(all, from, to, cycles, commitList = []) {
  const inWindow = all.filter((c) => c.committed >= from && c.committed < to);
  const weeks = (to - from) / (7 * DAY);
  const n = inWindow.length;
  const pct = (k) => (n ? (100 * k) / n : null);
  const reworked = inWindow.filter((c) => {
    const earlier = all.filter((p) => p.committed < c.committed && p.committed >= c.committed - REWORK_DAYS * DAY && p.sha !== c.sha);
    const touched = new Set(earlier.flatMap((p) => p.files.filter((f) => !NOT_CODE.test(f))));
    return c.files.some((f) => !NOT_CODE.test(f) && touched.has(f));
  }).length;
  const windowCycles = cycles.filter((x) => x.at >= from && x.at < to).map((x) => x.hours);
  return {
    changes: n,
    per_week: n / weeks,
    cycle_hours: windowCycles.length >= MIN_SAMPLES ? median(windowCycles) : null,
    cycle_samples: windowCycles.length,
    median_lines: median(inWindow.map((c) => c.lines)),
    revert_pct: pct(inWindow.filter((c) => c.revert).length),
    rework_pct: pct(reworked),
    authors: new Set(inWindow.map((c) => c.author)).size,
    ai_pct: (() => {
      const cs = commitList.filter((c) => c.at >= from && c.at < to);
      return cs.length ? (100 * cs.filter((c) => c.ai).length) / cs.length : null;
    })(),
  };
}

export function analyze(dir, opts = {}) {
  const branch = opts.branch ?? defaultBranch(dir);
  const adoption = opts.adoption ? { date: opts.adoption, source: 'given' } : detectAdoption(dir, branch);
  if (!adoption) throw new Error('No sign of AI adoption found (no AGENTS.md or CLAUDE.md, no AI co-authored commits). Pass --adoption YYYY-MM-DD.');
  const pivot = Date.parse(`${adoption.date}T00:00:00Z`);
  if (Number.isNaN(pivot)) throw new Error(`--adoption must be a date (YYYY-MM-DD), got "${adoption.date}"`);
  const now = opts.now ?? Date.now();
  const windowDays = opts.window ?? 90;
  const afterEnd = Math.min(pivot + windowDays * DAY, now);
  const length = afterEnd - pivot;
  if (length < 14 * DAY) throw new Error(`Only ${Math.max(0, Math.round(length / DAY))} days of history after ${adoption.date}; at least 14 are needed. Pick an earlier date or wait.`);
  const beforeStart = pivot - length;

  let all = changes(dir, branch, iso(beforeStart - REWORK_DAYS * DAY), new Date(afterEnd).toISOString());
  if (!opts.includeBots) all = all.filter((c) => !BOTS.test(c.author));

  let cycles;
  let cycleSource;
  if (opts.github || opts.prsFile) {
    cycles = pullRequests({ dir, file: opts.prsFile, since: iso(beforeStart), until: iso(afterEnd), base: branch }).map((p) => ({ at: p.merged, hours: p.hours }));
    cycleSource = 'pull request opened → merged (GitHub)';
  } else {
    cycles = all.filter((c) => c.committed >= beforeStart && c.parents.length > 1).slice(-1000).map((c) => ({ at: c.committed, hours: mergeCycleHours(dir, c) })).filter((x) => x.hours !== null);
    cycleSource = 'first commit on the branch → merge (merge commits only)';
  }
  let commitList = commits(dir, branch, iso(beforeStart), new Date(afterEnd).toISOString());
  if (!opts.includeBots) commitList = commitList.filter((c) => !BOTS.test(c.author));
  const before = metrics(all, beforeStart, pivot, cycles, commitList);
  const after = metrics(all, pivot, afterEnd, cycles, commitList);
  return {
    repo: basename(resolve(dir)),
    branch,
    adoption,
    window_days: Math.round(length / DAY),
    before: { from: iso(beforeStart), to: iso(pivot), ...before },
    after: { from: iso(pivot), to: iso(afterEnd), ...after },
    cycle_source: cycleSource,
  };
}

// --- Output ---------------------------------------------------------------------------

const fmtNum = (x, digits = 1) => (x === null ? 'n/a' : x.toFixed(digits).replace(/\.0+$/, ''));
const fmtHours = (h) => (h === null ? 'n/a' : h < 48 ? `${fmtNum(h)} h` : `${fmtNum(h / 24)} days`);
const relChange = (a, b) => {
  if (a === null || b === null || a === 0) return '—';
  if (b / a >= 3) return `×${fmtNum(b / a)}`;
  return `${b >= a ? '+' : '−'}${Math.round(Math.abs((100 * (b - a)) / a))}%`;
};
const ptsChange = (a, b) => {
  if (a === null || b === null) return '—';
  const d = fmtNum(Math.abs(b - a));
  return d === '0' ? '0 pts' : `${b >= a ? '+' : '−'}${d} pts`;
};

export function report(r) {
  const b = r.before;
  const a = r.after;
  const rows = [
    ['Changes merged per week', fmtNum(b.per_week), fmtNum(a.per_week), relChange(b.per_week, a.per_week)],
    [`Median cycle time${b.cycle_samples || a.cycle_samples ? ` (n=${b.cycle_samples} / ${a.cycle_samples})` : ''}`, fmtHours(b.cycle_hours), fmtHours(a.cycle_hours), relChange(b.cycle_hours, a.cycle_hours)],
    ['Median change size (lines)', fmtNum(b.median_lines, 0), fmtNum(a.median_lines, 0), relChange(b.median_lines, a.median_lines)],
    ['Reverts (% of changes)', `${fmtNum(b.revert_pct)}%`, `${fmtNum(a.revert_pct)}%`, ptsChange(b.revert_pct, a.revert_pct)],
    [`Rework (% of changes touching code changed in the prior ${REWORK_DAYS} days)`, `${fmtNum(b.rework_pct)}%`, `${fmtNum(a.rework_pct)}%`, ptsChange(b.rework_pct, a.rework_pct)],
    ['Active authors', String(b.authors), String(a.authors), relChange(b.authors, a.authors)],
    ['AI-written or co-written commits', `${fmtNum(b.ai_pct)}%`, `${fmtNum(a.ai_pct)}%`, ptsChange(b.ai_pct, a.ai_pct)],
  ];
  return [
    `# AI adoption impact: ${r.repo}`,
    '',
    `Comparing the ${r.window_days} days before and after ${r.adoption.date} (${r.adoption.source}) on \`${r.branch}\`: ${b.changes} changes before, ${a.changes} after.`,
    '',
    `| Metric | Before (${b.from} → ${b.to}) | After (${a.from} → ${a.to}) | Change |`,
    '|---|---|---|---|',
    ...rows.map((x) => `| ${x.join(' | ')} |`),
    '',
    `Cycle time: ${r.cycle_source}${b.cycle_hours === null || a.cycle_hours === null ? `; n/a means fewer than ${MIN_SAMPLES} samples (squash-merge repositories: use --github)` : ''}. Bots are excluded.`,
    '',
    'Read this as a signal, not proof: other things changed in the same period too. Pair it with what your engineers say about where agents help.',
  ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      adoption: { type: 'string' }, window: { type: 'string' }, branch: { type: 'string' },
      github: { type: 'boolean' }, 'prs-file': { type: 'string' }, 'include-bots': { type: 'boolean' }, json: { type: 'boolean' },
    },
  });
  const dir = positionals[0] ?? process.cwd();
  try {
    if (!existsSync(dir)) throw new Error(`No such directory: ${dir}`);
    git(dir, ['rev-parse', '--git-dir']);
    const r = analyze(dir, {
      adoption: values.adoption, window: values.window ? Number(values.window) : undefined, branch: values.branch,
      github: values.github, prsFile: values['prs-file'], includeBots: values['include-bots'],
    });
    console.log(values.json ? JSON.stringify(r, null, 2) : report(r));
  } catch (e) {
    console.error(String(e.stderr || e.message).trim());
    process.exit(2);
  }
}
