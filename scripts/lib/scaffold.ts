// Creates tools/<slug>/ from templates/<type>/, filling the placeholders.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TYPES, walk, type ToolType } from './model.ts';

export type ScaffoldInput = { slug: string; type: ToolType; goal: string; name: string; job: string; today?: string };

/** Types without their own template start from another one. */
export const TEMPLATE_FOR: Record<ToolType, string> = {
  skill: 'skill',
  hooks: 'hooks',
  subagent: 'subagent',
  plugin: 'skill',
  mcp: 'mcp',
  'eval-kit': 'eval-kit',
  'ci-action': 'ci-action',
};

export function scaffold(root: string, input: ScaffoldInput, templatesRoot = root): string {
  if (!TYPES.includes(input.type)) throw new Error(`type must be one of ${TYPES.join(', ')}`);
  const src = join(templatesRoot, 'templates', TEMPLATE_FOR[input.type]);
  const dest = join(root, 'tools', input.slug);
  if (!existsSync(src)) throw new Error(`no template at ${src}`);
  if (existsSync(dest)) throw new Error(`tools/${input.slug} already exists`);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, { recursive: true });
  const values: Record<string, string> = {
    __SLUG__: input.slug,
    __NAME__: input.name,
    __GOAL__: input.goal,
    __JOB__: input.job,
    __TYPE__: input.type,
    __TODAY__: input.today ?? new Date().toISOString().slice(0, 10),
  };
  const fill = (s: string) => s.replace(/__(SLUG|NAME|GOAL|JOB|TYPE|TODAY)__/g, (m) => values[m]);
  // Rename paths that contain placeholders (deepest first), then fill file contents.
  for (const f of walk(dest).reverse()) {
    if (f.includes('__SLUG__')) {
      const to = join(dest, fill(f));
      mkdirSync(dirname(to), { recursive: true });
      renameSync(join(dest, f), to);
    }
  }
  // Renaming files leaves their placeholder folders behind, holding only empty folders: remove them.
  for (const e of readdirSync(dest, { recursive: true, withFileTypes: true }))
    if (e.isDirectory() && e.name.includes('__SLUG__') && walk(join(e.parentPath, e.name)).length === 0) rmSync(join(e.parentPath, e.name), { recursive: true, force: true });
  for (const f of walk(dest)) {
    const p = join(dest, f);
    writeFileSync(p, fill(readFileSync(p, 'utf8')));
  }
  return dest;
}
