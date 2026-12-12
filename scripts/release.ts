// Publishes a GitHub release for every tool version that has no release yet.
// Tag: <slug>--v<version>. Asset: <slug>--v<version>.zip, holding the tool folder
// plus a one-plugin marketplace, so it installs offline with either agent:
//   unzip agent-guardrails--v1.3.0.zip && claude plugin marketplace add ./agent-guardrails
// Runs in CI on main (needs `gh` and GH_TOKEN).  node scripts/release.ts [--dry-run]
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { marketplace } from './lib/generate.ts';
import { hasPluginComponents, loadTools, releaseTag, sortedTools, type Tool } from './lib/model.ts';

export function changelogSection(root: string, t: Tool): string {
  const text = readFileSync(join(root, 'tools', t.slug, 'CHANGELOG.md'), 'utf8');
  const start = text.indexOf(`## ${t.version}`);
  if (start === -1) return '';
  const rest = text.slice(start).split('\n').slice(1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
}

export function pending(root: string, existingTags: Set<string>): Tool[] {
  return sortedTools(loadTools(root)).filter((t) => !existingTags.has(releaseTag(t)));
}

/** Builds dist/<tag>.zip and returns its path. */
export function buildZip(root: string, t: Tool): string {
  const tag = releaseTag(t);
  const stage = join(root, 'dist', 'stage', t.slug);
  rmSync(join(root, 'dist', 'stage'), { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  const exclude = (src: string) => !/[/\\](tests|demo)([/\\]|$)/.test(src.slice(join(root, 'tools', t.slug).length));
  if (hasPluginComponents(root, t.slug)) {
    cpSync(join(root, 'tools', t.slug), join(stage, t.slug), { recursive: true, filter: exclude });
    const m = marketplace(root, [{ slug: t.slug, file: '', data: t }]);
    m.plugins = m.plugins.map((p) => ({ ...p, source: `./${t.slug}` }));
    mkdirSync(join(stage, '.claude-plugin'), { recursive: true });
    writeFileSync(join(stage, '.claude-plugin', 'marketplace.json'), `${JSON.stringify(m, null, 2)}\n`);
  } else {
    cpSync(join(root, 'tools', t.slug), stage, { recursive: true, filter: exclude });
  }
  const zip = join(root, 'dist', `${tag}.zip`);
  rmSync(zip, { force: true });
  execFileSync('zip', ['-qrX', zip, t.slug], { cwd: join(root, 'dist', 'stage') });
  return zip;
}

if (import.meta.main) {
  const root = process.cwd();
  const dry = process.argv.includes('--dry-run');
  const tags = new Set(execFileSync('git', ['tag', '--list'], { encoding: 'utf8' }).split('\n').filter(Boolean));
  const todo = pending(root, tags);
  if (todo.length === 0) console.log('Every tool version is released.');
  for (const t of todo) {
    const tag = releaseTag(t);
    if (dry) { console.log(`would release ${tag}`); continue; }
    const zip = buildZip(root, t);
    const notes = changelogSection(root, t) || `${t.name} ${t.version}.`;
    execFileSync('gh', ['release', 'create', tag, zip, '--title', `${t.name} ${t.version}`, '--notes', notes, '--target', process.env.GITHUB_SHA ?? 'main'], { stdio: 'inherit' });
    console.log(`released ${tag}`);
  }
  if (existsSync(join(root, 'dist', 'stage'))) rmSync(join(root, 'dist', 'stage'), { recursive: true, force: true });
}
