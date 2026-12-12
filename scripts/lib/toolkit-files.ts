// Reading the .toolkit/ working files, validated. Runs under plain Node.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { BacklogInput } from './backlog.ts';

const list = (root: string, file: string): unknown[] => {
  const path = join(root, '.toolkit', file);
  if (!existsSync(path)) return [];
  const data = parse(readFileSync(path, 'utf8'));
  if (data === null) return [];
  if (!Array.isArray(data)) throw new Error(`.toolkit/${file} must be a YAML list`);
  return data;
};

export function loadCandidates(root: string): BacklogInput['candidates'] {
  return list(root, 'candidates.yaml').map((c, i) => {
    const r = c as Record<string, unknown>;
    for (const k of ['slug', 'name', 'goal', 'type', 'job']) if (typeof r[k] !== 'string' || !r[k]) throw new Error(`.toolkit/candidates.yaml item ${i + 1}: ${k} is required`);
    return r as BacklogInput['candidates'][number];
  });
}

export function loadParked(root: string): BacklogInput['parked'] {
  return list(root, 'parked.yaml').map((p, i) => {
    const r = p as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.reason !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) throw new Error(`.toolkit/parked.yaml item ${i + 1}: needs id, date and reason`);
    return { id: r.id, date: String(r.date), reason: r.reason };
  });
}

export type Signals = BacklogInput['signals'] & { date: string };

export function loadSignals(root: string): Signals | null {
  const path = join(root, '.toolkit', 'signals.json');
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}
