// npm run park -- <item id> "<reason>" — sets a backlog item aside for 28 days after three failed attempts.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stringify } from 'yaml';
import { loadParked } from './lib/toolkit-files.ts';

const [id, ...words] = process.argv.slice(2);
const reason = words.join(' ').trim();
if (!id || !reason) throw new Error('usage: npm run park -- <item id> "<reason>"');
const root = process.cwd();
const file = join(root, '.toolkit', 'parked.yaml');
const header = readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('#')).join('\n');
const parked = [...loadParked(root), { id, date: new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10), reason: reason.slice(0, 300) }];
writeFileSync(file, `${header}\n${stringify(parked)}`);
console.log(`Parked ${id}`);
