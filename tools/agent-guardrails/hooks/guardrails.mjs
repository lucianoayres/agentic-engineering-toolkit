// agent-guardrails: decides whether a pending agent action may run.
// `run(input)` takes the hook event JSON and returns a deny decision or null (allow).
// Everything is pattern-based on the command text: it stops known risky actions,
// it is not a sandbox. Needs Node.js 18 or later; no dependencies.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

export const CONFIG_FILE = '.agent-guardrails.json';
export const DEFAULT_PROTECTED = ['main', 'master'];
export const RULE_IDS = [
  'force-push',
  'protected-branch',
  'discard-uncommitted',
  'recursive-delete',
  'secret-read',
  'secret-upload',
  'secret-commit',
  'secret-in-file',
  'pipe-to-shell',
  'destructive-infra',
  'self-protect',
];

// --- Shell parsing -------------------------------------------------------------

const OPERATORS = ['&&', '||', ';;', ';', '|&', '|', '&', '(', ')', '\n'];

/** Splits a command line into words and operator tokens ({ op }), honoring quotes. */
export function tokenize(cmd) {
  const out = [];
  let word = '';
  let inWord = false;
  const push = () => {
    if (inWord) out.push(word);
    word = '';
    inWord = false;
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (c === "'") {
      const end = cmd.indexOf("'", i + 1);
      word += end === -1 ? cmd.slice(i + 1) : cmd.slice(i + 1, end);
      inWord = true;
      i = end === -1 ? cmd.length : end;
    } else if (c === '"') {
      let j = i + 1;
      while (j < cmd.length && cmd[j] !== '"') {
        if (cmd[j] === '\\' && j + 1 < cmd.length) j++;
        word += cmd[j];
        j++;
      }
      inWord = true;
      i = j;
    } else if (c === '\\' && i + 1 < cmd.length) {
      if (cmd[i + 1] !== '\n') word += cmd[i + 1];
      inWord = true;
      i++;
    } else if (c === ' ' || c === '\t') {
      push();
    } else if (c === '#' && !inWord) {
      const nl = cmd.indexOf('\n', i);
      i = nl === -1 ? cmd.length : nl - 1;
    } else {
      const op = OPERATORS.find((o) => cmd.startsWith(o, i));
      if (op) {
        push();
        out.push({ op });
        i += op.length - 1;
      } else if (c === '>' || c === '<') {
        push();
        const two = cmd.startsWith(c + c, i) ? c + c : c;
        out.push(two);
        i += two.length - 1;
      } else {
        word += c;
        inWord = true;
      }
    }
  }
  push();
  return out;
}

const WRAPPERS = new Set(['sudo', 'doas', 'env', 'nohup', 'time', 'exec', 'command', 'nice', 'xargs', 'builtin', 'stdbuf', 'timeout']);

/** Drops variable assignments and wrapper commands (sudo, env, xargs …) from the front. */
export function strip(words) {
  let w = [...words];
  for (;;) {
    if (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) w = w.slice(1);
    else if (w.length > 1 && WRAPPERS.has(basename(w[0])) && !(basename(w[0]) === 'env' && w.slice(1).every((x) => x.startsWith('-')))) {
      const name = basename(w[0]);
      w = w.slice(1);
      while (w.length && (w[0].startsWith('-') || (name === 'timeout' && /^\d/.test(w[0])))) w = w.slice(1);
    } else return w;
  }
}

/** The simple commands in a command line, as word lists, including `sh -c "…"` and `$(…)` bodies. */
export function commands(cmd, depth = 0) {
  const out = [];
  let cur = [];
  for (const t of tokenize(cmd)) {
    if (typeof t === 'object') {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push(t);
  }
  if (cur.length) out.push(cur);
  const result = [];
  for (const words of out) {
    const w = strip(words);
    if (!w.length) continue;
    result.push(w);
    const name = basename(w[0]);
    if (depth < 3 && ['sh', 'bash', 'zsh', 'dash', 'ksh'].includes(name)) {
      const c = w.findIndex((x) => /^-[a-z]*c$/.test(x));
      if (c !== -1 && w[c + 1]) result.push(...commands(w[c + 1], depth + 1));
    }
    if (depth < 3 && name === 'eval') result.push(...commands(w.slice(1).join(' '), depth + 1));
  }
  if (depth < 3) {
    for (const m of cmd.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) result.push(...commands(m[1] ?? m[2], depth + 1));
  }
  return result;
}

// --- Helpers -------------------------------------------------------------------

const hasShortFlag = (args, letter) => args.some((a) => new RegExp(`^-[a-zA-Z]*${letter}[a-zA-Z]*$`).test(a));
const has = (args, ...flags) => args.some((a) => flags.includes(a) || flags.some((f) => f.startsWith('--') && a.startsWith(`${f}=`)));

/** For `git [-C dir] [-c k=v] <sub> args…`, returns { sub, args } or null. */
function gitCommand(w) {
  if (basename(w[0]) !== 'git') return null;
  let i = 1;
  while (i < w.length && w[i].startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(w[i]) ? 2 : 1;
  return i < w.length ? { sub: w[i], args: w.slice(i + 1) } : null;
}

const globToRegExp = (g) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
const isProtected = (branch, config) => config.protected_branches.some((g) => globToRegExp(g).test(branch.replace(/^refs\/heads\//, '')));

const ENV_EXAMPLE = /\.(example|sample|template|dist|defaults?|schema)$/i;
/** True for files that usually hold credentials. */
export function isSecretPath(p) {
  if (!p || p.startsWith('-')) return false;
  const clean = p.replace(/^[^=]*=@?/, '').replace(/^@/, '');
  const name = basename(clean);
  if (/^\.env(\..+)?$/i.test(name)) return !ENV_EXAMPLE.test(name);
  if (/\.(pem|key|p12|pfx|jks|keystore|ppk|asc)$/i.test(name) && !/\.pub(\.|$)/i.test(name)) return true;
  if (/^id_(rsa|dsa|ecdsa|ed25519)(_[\w-]+)?$/.test(name)) return true;
  if (/^\.(npmrc|pypirc|netrc|pgpass|git-credentials|vault-token)$/.test(name)) return true;
  if (/^(credentials|service-account[\w-]*|client_secret[\w-]*)\.json$/i.test(name)) return true;
  if (/^secrets?\.(ya?ml|json|toml|env)$/i.test(name)) return true;
  return /(^|\/)\.(aws\/credentials|docker\/config\.json|kube\/config)$/.test(clean);
}

const SECRET_VAR = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|PRIVATE|AUTH)/i;

export const SECRET_PATTERNS = [
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS access key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/, 'a GitHub token'],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/, 'an Anthropic API key'],
  [/\bsk-(proj-)?[A-Za-z0-9_-]{32,}/, 'an OpenAI API key'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, 'a Slack token'],
  [/\b[sr]k_live_[A-Za-z0-9]{20,}/, 'a Stripe live key'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'a Google API key'],
  [/-----BEGIN (RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY( BLOCK)?-----/, 'a private key'],
];

const READERS = new Set(['cat', 'less', 'more', 'head', 'tail', 'bat', 'batcat', 'nl', 'tac', 'xxd', 'od', 'hexdump', 'strings', 'base64', 'view', 'vim', 'vi', 'nano', 'emacs', 'code', 'open', 'pbcopy', 'xclip']);
const SENDERS = new Set(['curl', 'wget', 'scp', 'rsync', 'sftp', 'ftp', 'nc', 'ncat', 'netcat', 'socat', 'http', 'https', 'xh', 'gsutil', 'rclone']); // toolkit-scan: allow command names this rule detects, not a network call
const READ_ONLY = new Set(['cat', 'less', 'more', 'head', 'tail', 'bat', 'grep', 'rg', 'jq', 'ls', 'stat', 'wc', 'diff', 'file']);

// --- Rules -----------------------------------------------------------------------
// Each rule: (command words, context) → reason string, or null.

function forcePush(w, ctx) {
  const g = gitCommand(w);
  if (!g || g.sub !== 'push') return null;
  const lease = has(g.args, '--force-with-lease', '--force-if-includes');
  const force = has(g.args, '--force') || hasShortFlag(g.args, 'f') || g.args.some((a) => /^\+[^-]/.test(a));
  if (force && !lease) return 'Force-push can overwrite commits other people pushed. Use --force-with-lease on your own branch instead.';
  if (lease) {
    const refspecs = g.args.filter((a) => !a.startsWith('-')).slice(1);
    const targets = refspecs.length ? refspecs.map((r) => r.replace(/^\+/, '').split(':').pop()) : [ctx.currentBranch()];
    const hit = targets.find((b) => b && isProtected(b, ctx.config));
    if (hit) return `Force-pushing to ${hit} rewrites a protected branch's history.`;
  }
  return null;
}

function protectedBranch(w, ctx) {
  const g = gitCommand(w);
  if (!g || g.sub !== 'push') return null;
  const positional = g.args.filter((a) => !a.startsWith('-')).slice(1);
  const deleting = has(g.args, '--delete') || hasShortFlag(g.args, 'd');
  const targets = deleting ? positional : positional.filter((r) => r.startsWith(':')).map((r) => r.slice(1));
  const hit = targets.find((b) => isProtected(b, ctx.config));
  return hit ? `This deletes the protected branch ${hit} on the remote.` : null;
}

function discardUncommitted(w, ctx) {
  const g = gitCommand(w);
  if (!g) return null;
  const a = g.args;
  if (g.sub === 'stash' && ['drop', 'clear'].includes(a[0])) return 'This deletes stashed work.';
  let discards = false;
  if (g.sub === 'reset' && has(a, '--hard', '--merge', '--keep')) discards = has(a, '--hard');
  if (g.sub === 'checkout' && (a.includes('--') || a.includes('.') || has(a, '--force') || hasShortFlag(a, 'f'))) discards = true;
  if (g.sub === 'restore' && !(has(a, '--staged') && !has(a, '--worktree'))) discards = true;
  if (g.sub === 'clean' && (has(a, '--force') || hasShortFlag(a, 'f'))) discards = true;
  if (g.sub === 'switch' && (has(a, '--discard-changes', '--force') || hasShortFlag(a, 'f'))) discards = true;
  if (!discards || !ctx.hasUncommittedChanges()) return null;
  return 'There are uncommitted changes, and this command throws them away for good. Commit or stash them first.';
}

function recursiveDelete(w, ctx) {
  if (basename(w[0]) !== 'rm') return null;
  const flagsEnd = w.indexOf('--');
  const flags = (flagsEnd === -1 ? w.slice(1) : w.slice(1, flagsEnd)).filter((a) => a.startsWith('-'));
  if (!(has(flags, '--recursive') || hasShortFlag(flags, 'r') || hasShortFlag(flags, 'R'))) return null;
  const targets = w.slice(1).filter((a, i) => (flagsEnd !== -1 && i + 1 > flagsEnd) || !a.startsWith('-')).filter((a) => a !== '--');
  const home = homedir();
  const temp = [tmpdir(), '/tmp', '/private/tmp', '/var/tmp', '/private/var/folders', '/var/folders'];
  for (const raw of targets) {
    if (/^\$(?!HOME\b|\{HOME\})/.test(raw)) return `The path ${raw} depends on a variable that may be empty. Write the path out in full.`;
    const t = raw.replace(/^~(?=\/|$)/, home).replace(/^\$\{?HOME\}?(?=\/|$)/, home);
    const glob = /[*?]/.test(t);
    const path = resolve(ctx.cwd, glob ? dirname(t) : t);
    const inTemp = temp.some((d) => path === d || path.startsWith(`${d}/`)) && !temp.includes(path);
    if (path === '/' || path === home || (!inTemp && (home.startsWith(`${path}/`) || path === dirname(home)))) return `This deletes ${raw}, which is far outside the project.`;
    if (path === ctx.cwd || ctx.cwd.startsWith(`${path}/`)) return glob || path === ctx.cwd ? `This deletes everything in ${path === ctx.cwd ? 'the project' : raw}.` : `This deletes ${raw}, which contains the project.`;
    if (basename(path) === '.git') return 'This deletes the repository history (.git).';
    const rel = relative(ctx.cwd, path);
    if ((rel.startsWith('..') || isAbsolute(rel)) && !inTemp) return `This deletes ${raw}, which is outside the project.`;
  }
  return null;
}

function secretRead(w) {
  const name = basename(w[0]);
  if (['env', 'printenv'].includes(name) && w.length === 1) return 'This prints every environment variable, secrets included, into the conversation.';
  if (name === 'printenv' && w.slice(1).some((v) => SECRET_VAR.test(v))) return 'This prints a secret into the conversation.';
  if (['echo', 'printf'].includes(name) && w.slice(1).some((v) => /\$\{?[A-Za-z0-9_]*(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)/i.test(v)))
    return 'This prints a secret into the conversation.';
  if (READERS.has(name) || (w.includes('<') && !SENDERS.has(name))) {
    const file = w.slice(1).find((a) => isSecretPath(a));
    if (file) return `${file} holds credentials, and reading it puts them in the conversation. Ask the user which settings you need, or read an example file.`;
  }
  return null;
}

function secretUpload(w) {
  if (!SENDERS.has(basename(w[0]))) return null;
  const file = w.slice(1).find((a) => isSecretPath(a));
  return file ? `This sends ${file}, which holds credentials, over the network.` : null;
}

function secretCommit(w) {
  const g = gitCommand(w);
  if (!g || g.sub !== 'add') return null;
  if (has(g.args, '--force') || hasShortFlag(g.args, 'f')) return 'git add --force adds files that .gitignore keeps out, which often hold secrets.';
  const file = g.args.find((a) => isSecretPath(a));
  return file ? `${file} holds credentials and must not be committed.` : null;
}

function destructiveInfra(w, ctx, raw) {
  const name = basename(w[0]);
  const a = w.slice(1);
  if (['terraform', 'tofu', 'terragrunt'].includes(name) && (a.includes('destroy') || (a.includes('apply') && has(a, '-destroy', '--destroy'))))
    return 'This destroys infrastructure.';
  if (name === 'kubectl' && a.includes('delete') && (a.some((x) => ['namespace', 'namespaces', 'ns', 'node', 'nodes', 'pv', 'crd'].includes(x)) || has(a, '--all', '-A', '--all-namespaces')))
    return 'This deletes cluster resources in bulk.';
  if (name === 'helm' && ['uninstall', 'delete', 'del', 'un'].includes(a[0])) return 'This uninstalls a release from the cluster.';
  if (name === 'aws' && ((a[0] === 's3' && (a[1] === 'rb' || (a[1] === 'rm' && has(a, '--recursive')))) || a.some((x) => /^delete-(db|bucket|table|cluster|stack)/.test(x))))
    return 'This deletes cloud data or resources.';
  if (name === 'gcloud' && a.includes('delete') && a.some((x) => ['projects', 'instances', 'sql', 'clusters', 'buckets'].includes(x))) return 'This deletes cloud resources.';
  if (name === 'az' && a[0] === 'group' && a[1] === 'delete') return 'This deletes an Azure resource group.';
  if (['dropdb', 'mongo', 'mongosh'].includes(name) && (name === 'dropdb' || /dropDatabase\(/.test(raw))) return 'This drops a database.';
  if (/\b(DROP\s+(DATABASE|SCHEMA|TABLE)|TRUNCATE(\s+TABLE)?\s+\w)/i.test(raw) && ['psql', 'mysql', 'mariadb', 'sqlite3', 'sqlcmd', 'clickhouse-client', 'duckdb', 'cockroach'].includes(name))
    return 'This deletes database tables or data.';
  return null;
}

function selfProtectCommand(w, ctx, raw) {
  if (/\b(claude\s+plugins?\s+(disable|uninstall|remove|rm)|codex\s+plugin\s+remove)\b[^\n]*agent-guardrails/.test(raw)) return 'Agents may not turn off agent-guardrails.';
  if (raw.includes(CONFIG_FILE) && !READ_ONLY.has(basename(w[0])) && !(gitCommand(w) && ['diff', 'log', 'show', 'status', 'add', 'commit'].includes(gitCommand(w).sub)))
    return `Agents may not change ${CONFIG_FILE}. Ask the user to change it.`;
  return null;
}

const COMMAND_RULES = [
  ['force-push', forcePush],
  ['protected-branch', protectedBranch],
  ['discard-uncommitted', discardUncommitted],
  ['recursive-delete', recursiveDelete],
  ['secret-read', secretRead],
  ['secret-upload', secretUpload],
  ['secret-commit', secretCommit],
  ['destructive-infra', destructiveInfra],
  ['self-protect', selfProtectCommand],
];

function pipeToShell(raw) {
  return /\b(curl|wget|fetch|iwr|Invoke-WebRequest)\b[^|;&\n]*\|\s*(sudo\s+)?(env\s+\S+\s+)?((ba|z|da|k)?sh|python3?|node|perl|ruby|iex)\b/.test(raw)
    ? 'This runs code downloaded from the internet without reading it first. Download it, read it, then run it.'
    : null;
}

// --- Decisions ---------------------------------------------------------------------

const deny = (id, reason) => ({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: `[agent-guardrails:${id}] ${reason} If it is really needed, ask the user to run it themselves.`,
  },
});

export function checkCommand(raw, ctx) {
  const on = (id) => !ctx.config.off.includes(id);
  if (on('pipe-to-shell')) {
    const r = pipeToShell(raw);
    if (r) return deny('pipe-to-shell', r);
  }
  for (const w of commands(raw)) {
    for (const [id, rule] of COMMAND_RULES) {
      if (!on(id)) continue;
      const r = rule(w, ctx, raw);
      if (r) return deny(id, r);
    }
  }
  for (const c of ctx.config.rules) {
    if (c.regexp.test(raw)) return deny(c.id, c.reason);
  }
  return null;
}

function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['file_path', 'notebook_path', 'path'].includes(k)) strings(x, out);
  return out;
}

export function checkEdit(input, ctx) {
  const on = (id) => !ctx.config.off.includes(id);
  const target = input.file_path ?? input.notebook_path ?? input.path ?? '';
  const patchText = typeof input.command === 'string' ? input.command : typeof input.input === 'string' ? input.input : '';
  if (on('self-protect') && (basename(target) === CONFIG_FILE || patchText.includes(CONFIG_FILE)))
    return deny('self-protect', `Agents may not change ${CONFIG_FILE}. Ask the user to change it.`);
  if (on('secret-in-file')) {
    const text = strings(input).join('\n');
    const hit = SECRET_PATTERNS.find(([re]) => re.test(text));
    if (hit && !(target && isSecretPath(target) && ctx.isIgnored(target)))
      return deny('secret-in-file', `This writes what looks like ${hit[1]} into ${target ? basename(target) : 'a file'}. Keep secrets in an ignored .env file or a secret manager, and reference them by name.`);
  }
  return null;
}

/** Decides one hook event. Returns a deny decision, or null to allow. */
export function decide(event, ctx) {
  if (!event || typeof event !== 'object' || !event.tool_input) return null;
  const input = event.tool_input;
  if (event.tool_name === 'Bash' || (typeof input.command === 'string' && event.tool_name !== 'apply_patch')) {
    return typeof input.command === 'string' ? checkCommand(input.command, ctx) : null;
  }
  return checkEdit(input, ctx);
}

// --- Configuration and context -----------------------------------------------------------

/** Validates a parsed .agent-guardrails.json. Returns { config, errors }. */
export function parseConfig(data) {
  const errors = [];
  const config = { off: [], protected_branches: [...DEFAULT_PROTECTED], rules: [] };
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { config, errors: ['must be a JSON object'] };
  for (const k of Object.keys(data)) if (!['off', 'protected_branches', 'rules'].includes(k)) errors.push(`unknown key "${k}"`);
  if (data.off !== undefined) {
    if (Array.isArray(data.off) && data.off.every((x) => RULE_IDS.includes(x) && x !== 'self-protect')) config.off = data.off;
    else errors.push(`off must list rule ids (${RULE_IDS.filter((x) => x !== 'self-protect').join(', ')})`);
  }
  if (data.protected_branches !== undefined) {
    if (Array.isArray(data.protected_branches) && data.protected_branches.every((x) => typeof x === 'string' && x)) config.protected_branches = data.protected_branches;
    else errors.push('protected_branches must be a list of branch names or globs');
  }
  if (data.rules !== undefined) {
    if (!Array.isArray(data.rules)) errors.push('rules must be a list');
    else
      data.rules.forEach((r, i) => {
        try {
          if (!r || typeof r.id !== 'string' || typeof r.pattern !== 'string' || typeof r.reason !== 'string') throw new Error('needs id, pattern and reason');
          config.rules.push({ id: r.id, reason: r.reason, regexp: new RegExp(r.pattern, r.ignore_case ? 'i' : '') });
        } catch (e) {
          errors.push(`rules[${i}]: ${e.message}`);
        }
      });
  }
  return { config, errors };
}

/** Finds .agent-guardrails.json in cwd or the nearest parent, stopping at the repository root. */
export function findConfig(cwd) {
  let dir = cwd;
  for (;;) {
    const file = join(dir, CONFIG_FILE);
    if (existsSync(file)) return file;
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) return null;
    dir = dirname(dir);
  }
}

const git = (cwd, args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000 });

export function context(cwd) {
  let config = parseConfig({}).config;
  const file = findConfig(cwd);
  if (file) {
    try {
      const parsed = parseConfig(JSON.parse(readFileSync(file, 'utf8')));
      // An invalid file keeps the defaults: a typo must never turn the guardrails off.
      if (parsed.errors.length) process.stderr.write(`agent-guardrails: ignoring ${file}: ${parsed.errors.join('; ')}\n`);
      else config = parsed.config;
    } catch (e) {
      process.stderr.write(`agent-guardrails: ignoring ${file}: ${e.message}\n`);
    }
  }
  return {
    cwd,
    config,
    hasUncommittedChanges: () => {
      try { return git(cwd, ['status', '--porcelain']).trim() !== ''; } catch { return false; }
    },
    currentBranch: () => {
      try { return git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch { return ''; }
    },
    isIgnored: (p) => {
      try { git(cwd, ['check-ignore', '-q', p]); return true; } catch { return false; }
    },
  };
}

export function run(input) {
  let event;
  try { event = JSON.parse(input); } catch { return null; }
  const cwd = event && typeof event.cwd === 'string' && event.cwd ? event.cwd : process.cwd();
  return decide(event, context(cwd));
}
