import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from '../scripts/build.ts';
import type { ToolType } from '../scripts/lib/model.ts';
import { scaffold } from '../scripts/lib/scaffold.ts';

export const REPO = resolve(import.meta.dirname, '..');

/** A throwaway repo root with the real goals, README and templates, and no tools. */
export function emptyRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'toolkit-'));
  for (const p of ['goals', 'templates', 'README.md']) cpSync(join(REPO, p), join(root, p), { recursive: true });
  return root;
}

export const JOB = 'Stops force-pushes before they run, so agents can work with less supervision.';

/** A throwaway root holding one freshly scaffolded, built tool. */
export function rootWithTool(type: ToolType = 'hooks', slug = 'sample-tool'): string {
  const root = emptyRoot();
  scaffold(root, { slug, type, goal: 'agent-autonomy', name: 'Sample tool', job: JOB, today: '2026-12-11' });
  build(root);
  return root;
}
