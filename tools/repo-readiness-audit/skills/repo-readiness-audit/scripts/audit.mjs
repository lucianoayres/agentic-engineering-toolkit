#!/usr/bin/env node
// Scores a repository for coding-agent readiness (0–100) and detects the commands an
// agent needs. Reads file names and a few config files; never runs project code,
// never changes files.
// Usage: node audit.mjs [dir] [--json] [--draft]
//   --draft  print a starting AGENTS.md built from what was detected
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

const SKIP = new Set(['.git', 'node_modules', 'dist', 'build', 'out', 'target', '.venv', 'venv', 'vendor', '.next', '__pycache__', 'coverage', '.turbo']);
const BIG_FILE = 5 * 1024 * 1024;
const BRIEFS = ['AGENTS.md', 'CLAUDE.md', '.github/copilot-instructions.md', '.cursorrules', 'GEMINI.md'];

// --- Reading the repository ---------------------------------------------------------

export function repoFiles(dir) {
  try {
    const out = execFileSync('git', ['-C', dir, 'ls-files', '-co', '--exclude-standard'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    return { git: true, files: out.split('\n').filter(Boolean).sort() };
  } catch {
    const files = [];
    const visit = (d, rel) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (SKIP.has(e.name)) continue;
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) visit(join(d, e.name), r);
        else if (e.isFile()) files.push(r);
      }
    };
    visit(dir, '');
    return { git: false, files: files.sort() };
  }
}

function trackedFiles(dir) {
  try {
    return execFileSync('git', ['-C', dir, 'ls-files'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean);
  } catch {
    return null;
  }
}

const read = (dir, f) => {
  try { return readFileSync(join(dir, f), 'utf8'); } catch { return ''; }
};
const json = (dir, f) => {
  try { return JSON.parse(read(dir, f)); } catch { return null; }
};

// --- Detecting the toolchain and commands ------------------------------------------------

const NPM_DEFAULT_TEST = /no test specified/;

function makeTargets(text) {
  return new Set([...text.matchAll(/^([A-Za-z0-9_.-]+)\s*:(?!=)/gm)].map((m) => m[1]));
}

/** Detects languages and the install, test, lint, format, typecheck, build and run commands. */
export function detect(dir, files) {
  const set = new Set(files);
  const hasFile = (f) => set.has(f);
  const any = (re) => files.some((f) => re.test(f));
  const langs = [];
  const cmd = {};
  const put = (k, v) => { if (v && !cmd[k]) cmd[k] = v; };

  if (hasFile('Makefile')) {
    const t = makeTargets(read(dir, 'Makefile'));
    for (const [k, names] of Object.entries({ test: ['test', 'tests', 'check'], lint: ['lint'], format: ['fmt', 'format'], build: ['build'], install: ['install', 'setup', 'deps'], run: ['dev', 'run', 'serve', 'start'] })) {
      const n = names.find((x) => t.has(x));
      if (n) put(k, `make ${n}`);
    }
  }
  if (hasFile('package.json')) {
    langs.push(hasFile('tsconfig.json') || any(/\.tsx?$/) ? 'TypeScript' : 'JavaScript');
    const pkg = json(dir, 'package.json') ?? {};
    const pm = String(pkg.packageManager ?? '').split('@')[0]
      || (hasFile('pnpm-lock.yaml') ? 'pnpm' : hasFile('yarn.lock') ? 'yarn' : hasFile('bun.lockb') || hasFile('bun.lock') ? 'bun' : 'npm');
    const scripts = pkg.scripts ?? {};
    const runScript = (s) => (pm === 'npm' && ['test', 'start'].includes(s) ? `npm ${s}` : pm === 'yarn' ? `yarn ${s}` : `${pm} run ${s}`);
    put('install', pm === 'npm' ? (hasFile('package-lock.json') ? 'npm ci' : 'npm install') : `${pm} install`); // toolkit-scan: allow install commands reported to the user, never run
    if (scripts.test && !NPM_DEFAULT_TEST.test(scripts.test)) put('test', runScript('test'));
    for (const [k, names] of Object.entries({ lint: ['lint'], format: ['format', 'fmt', 'prettier'], typecheck: ['typecheck', 'type-check', 'check-types', 'tsc', 'check'], build: ['build'], run: ['dev', 'start', 'serve'] })) {
      const n = names.find((x) => scripts[x]);
      if (n) put(k, runScript(n));
    }
  }
  if (hasFile('pyproject.toml') || hasFile('setup.py') || hasFile('setup.cfg') || any(/^requirements[\w-]*\.txt$/)) {
    langs.push('Python');
    const py = read(dir, 'pyproject.toml');
    const runner = hasFile('uv.lock') ? 'uv run ' : hasFile('poetry.lock') ? 'poetry run ' : '';
    put('install', hasFile('uv.lock') ? 'uv sync' : hasFile('poetry.lock') ? 'poetry install' : hasFile('requirements.txt') ? 'pip install -r requirements.txt' : 'pip install -e .'); // toolkit-scan: allow install commands reported to the user, never run
    if (/pytest/.test(py) || hasFile('pytest.ini') || hasFile('conftest.py') || any(/^tests?\/.*test_.*\.py$/)) put('test', `${runner}pytest`);
    if (/\[tool\.ruff/.test(py) || hasFile('ruff.toml') || hasFile('.ruff.toml')) { put('lint', `${runner}ruff check .`); put('format', `${runner}ruff format .`); }
    else if (/\[tool\.black/.test(py)) put('format', `${runner}black .`);
    if (/\[tool\.mypy/.test(py) || hasFile('mypy.ini')) put('typecheck', `${runner}mypy .`);
    else if (/\[tool\.pyright/.test(py) || hasFile('pyrightconfig.json')) put('typecheck', `${runner}pyright`);
  }
  if (!langs.includes('Python') && any(/(^|\/)test_[\w-]+\.py$|_test\.py$/)) {
    langs.push('Python');
    const tests = files.filter((f) => /(^|\/)test_[\w-]+\.py$|_test\.py$/.test(f));
    const pytest = tests.some((f) => /^\s*(import pytest|from pytest)/m.test(read(dir, f)));
    const dirs = tests.map((f) => (f.includes('/') ? f.split('/')[0] : '.'));
    const top = ['tests', 'test'].find((d) => dirs.includes(d)) ?? dirs[0];
    put('test', pytest ? 'python3 -m pytest' : `python3 -m unittest discover -s ${top}`);
  } else if (!langs.length && any(/\.py$/)) langs.push('Python');
  if (hasFile('go.mod')) {
    langs.push('Go');
    put('install', 'go mod download');
    put('test', 'go test ./...');
    put('build', 'go build ./...');
    put('lint', hasFile('.golangci.yml') || hasFile('.golangci.yaml') ? 'golangci-lint run' : 'go vet ./...');
    put('format', 'gofmt -l .');
  }
  if (hasFile('Cargo.toml')) {
    langs.push('Rust');
    put('test', 'cargo test');
    put('build', 'cargo build');
    put('lint', 'cargo clippy');
    put('format', 'cargo fmt --check');
  }
  if (hasFile('pom.xml')) { langs.push('Java'); put('test', 'mvn test'); put('build', 'mvn package'); }
  if (hasFile('build.gradle') || hasFile('build.gradle.kts')) {
    langs.push(hasFile('build.gradle.kts') || any(/\.kt$/) ? 'Kotlin' : 'Java');
    const g = hasFile('gradlew') ? './gradlew' : 'gradle';
    put('test', `${g} test`);
    put('build', `${g} build`);
  }
  if (hasFile('Gemfile')) {
    langs.push('Ruby');
    put('install', 'bundle install');
    put('test', any(/^spec\//) ? 'bundle exec rspec' : 'bundle exec rake test');
    if (hasFile('.rubocop.yml')) put('lint', 'bundle exec rubocop');
  }
  if (any(/\.(sln|csproj|fsproj)$/)) { langs.push('.NET'); put('test', 'dotnet test'); put('build', 'dotnet build'); }
  return { languages: [...new Set(langs)], commands: cmd };
}

// --- Checks -----------------------------------------------------------------------

const LINT_FILES = /^(\.eslintrc(\.\w+)?|eslint\.config\.\w+|biome\.jsonc?|\.prettierrc(\.\w+)?|prettier\.config\.\w+|ruff\.toml|\.ruff\.toml|\.golangci\.ya?ml|\.rubocop\.yml|rustfmt\.toml|\.rustfmt\.toml|\.editorconfig|\.flake8|\.pylintrc|\.swiftlint\.yml|checkstyle\.xml|\.clang-format|deno\.jsonc?)$/;
const CI_FILES = /^(\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml|\.circleci\/config\.yml|azure-pipelines\.yml|Jenkinsfile|bitbucket-pipelines\.yml|\.buildkite\/.+|\.travis\.yml|\.drone\.yml)$/;
const LOCKFILES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock', 'uv.lock', 'poetry.lock', 'Pipfile.lock', 'go.sum', 'Cargo.lock', 'Gemfile.lock', 'composer.lock', 'gradle.lockfile', 'packages.lock.json']);
const PINS = /^(\.nvmrc|\.node-version|\.tool-versions|\.python-version|mise\.toml|\.mise\.toml|rust-toolchain(\.toml)?|\.ruby-version|\.java-version|\.sdkmanrc|global\.json|\.devcontainer\/devcontainer\.json|devcontainer\.json|flake\.nix|shell\.nix)$/;
// .npmrc and .pypirc count only when they hold a token or password (checked below).
const SECRET_FILE = /(^|\/)(\.env(\.(?!example|sample|template)[\w.-]+)?|id_(rsa|ed25519|ecdsa|dsa)|[\w.-]+\.(pem|p12|pfx|key)|credentials\.json|\.npmrc|\.pypirc)$/i;

function check(id, title, max, points, detail, fix) {
  return { id, title, max, points: Math.max(0, Math.min(max, points)), detail, fix: points >= max ? null : fix ?? null };
}

export function audit(dir) {
  const { git, files } = repoFiles(dir);
  const set = new Set(files);
  const { languages, commands } = detect(dir, files);
  const checks = [];

  const brief = BRIEFS.find((f) => set.has(f)) ?? files.find((f) => f.startsWith('.cursor/rules/'));
  const hasAgents = set.has('AGENTS.md');
  checks.push(check('agent-brief', 'Agent brief', 20, hasAgents ? 20 : brief ? 15 : 0,
    hasAgents ? 'AGENTS.md found' : brief ? `${brief} found, but no AGENTS.md` : 'No AGENTS.md or other agent instructions',
    hasAgents ? null : brief ? `Move the instructions into AGENTS.md (read by Codex and most agents) and make ${brief === 'CLAUDE.md' ? 'CLAUDE.md import it with "@AGENTS.md"' : `${brief} point to it`}.` : 'Add an AGENTS.md: what the repo is, the commands, the layout and the rules.'));

  const briefText = brief ? read(dir, brief) : '';
  const lines = briefText ? briefText.split('\n').length : 0;
  const mentionsTest = Boolean(briefText) && (commands.test ? briefText.includes(commands.test) || /\btest/i.test(briefText) : /\btest/i.test(briefText));
  const mentionsCommands = Boolean(briefText) && /```|`[^`]+`/.test(briefText);
  checks.push(check('brief-quality', 'Brief is short and gives the commands', 10, (brief && lines <= 300 ? 4 : 0) + (mentionsTest ? 4 : 0) + (mentionsCommands ? 2 : 0),
    !brief ? 'No brief to check' : `${lines} lines; ${mentionsTest ? 'says how to test' : 'never says how to run the tests'}`,
    !brief ? null : lines > 300 ? 'Trim the brief under 300 lines; agents read all of it on every task.' : 'Add the exact commands to install, test and lint.'));

  checks.push(check('test-command', 'Tests an agent can run', 15, commands.test ? 15 : 0,
    commands.test ? `\`${commands.test}\`` : 'No test command found',
    'Add a single command that runs the tests (a "test" script, Makefile target or standard runner config), so agents can check their own work.'));

  const lint = files.filter((f) => LINT_FILES.test(basename(f)) && !f.includes('/node_modules/'));
  const lintCmd = commands.lint || commands.format;
  checks.push(check('lint-format', 'Linter or formatter', 10, (lint.length || lintCmd ? 6 : 0) + (lintCmd ? 4 : 0),
    lint.length || lintCmd ? [lint.slice(0, 3).join(', '), lintCmd && `\`${lintCmd}\``].filter(Boolean).join('; ') : 'None found',
    lint.length ? 'Add a lint or format command agents can run.' : 'Add a linter or formatter config and a command for it, so style is checked by tools, not by reviewers.'));

  const typed = languages.some((l) => ['TypeScript', 'Go', 'Rust', 'Java', 'Kotlin', '.NET'].includes(l)) || Boolean(commands.typecheck);
  checks.push(check('types', 'Type checking', 5, typed ? 5 : languages.length ? 0 : 5,
    typed ? (commands.typecheck ? `\`${commands.typecheck}\`` : `Typed language (${languages.join(', ')})`) : languages.length ? 'No type checker configured' : 'No source language detected',
    'Add a type checker (mypy, pyright, TypeScript) so agents get fast feedback on mistakes.'));

  const ci = files.filter((f) => CI_FILES.test(f));
  checks.push(check('ci', 'Continuous integration', 10, ci.length ? 10 : 0, ci.length ? ci.slice(0, 2).join(', ') : 'No CI configuration found',
    'Run the tests in CI on every pull request, so agent changes are checked the same way as everyone else\'s.'));

  const lock = files.filter((f) => LOCKFILES.has(basename(f)) && !f.includes('/'));
  const pin = files.filter((f) => PINS.test(f));
  let pkg = null;
  if (set.has('package.json')) pkg = json(dir, 'package.json');
  const pinned = pin.length > 0 || Boolean(pkg?.engines?.node || pkg?.packageManager) || set.has('go.mod');
  checks.push(check('reproducible-setup', 'Reproducible setup', 10, (lock.length || !languages.length ? 5 : 0) + (pinned ? 5 : 0),
    [lock.length ? `lockfile ${lock[0]}` : 'no lockfile', pinned ? `runtime pinned${pin[0] ? ` (${pin[0]})` : ''}` : 'runtime version not pinned'].join('; '),
    !lock.length && languages.length ? 'Commit the lockfile so every agent gets the same dependencies.' : 'Pin the runtime version (.nvmrc, .python-version, .tool-versions or a devcontainer).'));

  const gitignore = read(dir, '.gitignore');
  const ignoresEnv = /^\s*(\/?\.env\*?|\*\.env|\.env\.\*|\.env\.local)\s*$/m.test(gitignore);
  const tracked = trackedFiles(dir) ?? (git ? files : []);
  const leaked = tracked.filter((f) => SECRET_FILE.test(f) && (!/(^|\/)\.(npmrc|pypirc)$/.test(f) || /(_authToken|_auth|_password|password)\s*[=:]/i.test(read(dir, f))));
  checks.push(check('secrets-hygiene', 'Secrets kept out of the repo', 10, (ignoresEnv ? 5 : 0) + (leaked.length ? 0 : 5),
    [ignoresEnv ? '.env is ignored' : '.env is not in .gitignore', leaked.length ? `committed: ${leaked.slice(0, 3).join(', ')}` : 'no credential files committed'].join('; '),
    leaked.length ? `Remove ${leaked[0]} from the repository, rotate what it held, and ignore it.` : 'Add .env to .gitignore, and commit a .env.example with the variable names instead.'));

  const readme = files.find((f) => /^readme(\.md|\.rst|\.txt)?$/i.test(f));
  const readmeText = readme ? read(dir, readme) : '';
  const setup = /^#+\s.*(install|setup|set up|getting started|quick ?start|develop|running|usage|build)/im.test(readmeText);
  checks.push(check('readme', 'README explains setup', 5, (readme ? 2 : 0) + (setup ? 3 : 0),
    !readme ? 'No README' : setup ? `${readme} has setup instructions` : `${readme} has no setup or usage section`,
    'Add a section on how to install, run and test the project.'));

  const big = tracked.filter((f) => { try { return statSync(join(dir, f)).size > BIG_FILE; } catch { return false; } });
  checks.push(check('repo-size', 'No huge files in the repo', 5, big.length ? 0 : 5, big.length ? `${big.length} file(s) over 5 MB, e.g. ${big[0]}` : 'No files over 5 MB',
    'Move large binaries and data out of the repository (Git LFS or storage); they slow down every clone and search.'));

  const score = checks.reduce((s, c) => s + c.points, 0);
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
  const fixes = checks.filter((c) => c.fix).sort((a, b) => b.max - b.points - (a.max - a.points)).map((c) => ({ check: c.id, gain: c.max - c.points, fix: c.fix }));
  return { repo: basename(dir), score, grade, languages, commands, checks, fixes, files: files.length, has_agents_md: hasAgents };
}

// --- Output ---------------------------------------------------------------------------

const COMMAND_LABELS = [['install', 'install dependencies'], ['test', 'run the tests'], ['lint', 'lint'], ['format', 'format'], ['typecheck', 'type-check'], ['build', 'build'], ['run', 'run locally']];

export function report(r) {
  const out = [`# Agent readiness: ${r.score}/100 (${r.grade})`, '', `Repository: ${r.repo} · ${r.languages.join(', ') || 'no language detected'} · ${r.files} files`, ''];
  out.push('| Check | Score | Finding |', '|---|---|---|');
  for (const c of r.checks) out.push(`| ${c.title} | ${c.points}/${c.max} | ${c.detail} |`);
  if (r.fixes.length) {
    out.push('', '## Fix first', '');
    r.fixes.slice(0, 3).forEach((f, i) => out.push(`${i + 1}. ${f.fix} (+${f.gain})`));
  }
  const cmds = COMMAND_LABELS.filter(([k]) => r.commands[k]);
  out.push('', '## Commands found', '');
  if (cmds.length) for (const [k, label] of cmds) out.push(`- ${label}: \`${r.commands[k]}\``);
  else out.push('- None detected.');
  return out.join('\n');
}

function topDirs(files) {
  const dirs = new Map();
  for (const f of files) {
    const i = f.indexOf('/');
    if (i === -1 || f.startsWith('.')) continue;
    const d = f.slice(0, i);
    dirs.set(d, (dirs.get(d) ?? 0) + 1);
  }
  return [...dirs.keys()].sort();
}

/** A starting AGENTS.md. Lines with <!-- … --> are for the agent to replace after reading the code. */
export function draft(r, files) {
  const cmds = COMMAND_LABELS.filter(([k]) => r.commands[k]);
  const width = Math.max(0, ...cmds.map(([k]) => r.commands[k].length));
  const lines = ['# AGENTS.md', '', '<!-- One or two sentences: what this repository is, who uses it, and the main technologies. -->', ''];
  lines.push('## Commands', '', '```sh');
  if (cmds.length) for (const [k, label] of cmds) lines.push(`${r.commands[k].padEnd(width)}  # ${label}`);
  else lines.push('<!-- The commands to install, test and run the project. -->');
  lines.push('```', '', '## Layout', '');
  const dirs = topDirs(files);
  if (dirs.length) for (const d of dirs) lines.push(`- \`${d}/\`: <!-- what lives here -->`);
  else lines.push('<!-- The main folders and what lives in each. -->');
  lines.push('', '## Rules', '');
  if (r.commands.test) lines.push(`- Run \`${r.commands.test}\` before every commit, and add or update a test for every change.`);
  if (r.commands.lint) lines.push(`- Run \`${r.commands.lint}\` and fix what it reports.`);
  lines.push('- <!-- Conventions an agent cannot guess from the code: naming, error handling, where new code goes, what never to change. -->', '- Never commit secrets. Configuration comes from environment variables.', '');
  return lines.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean' }, draft: { type: 'boolean' } } });
  const dir = positionals[0] ?? process.cwd();
  if (!existsSync(dir)) {
    console.error(`No such directory: ${dir}`);
    process.exit(2);
  }
  const r = audit(dir);
  if (values.draft) console.log(draft(r, repoFiles(dir).files));
  else if (values.json) console.log(JSON.stringify(r, null, 2));
  else console.log(report(r));
}
