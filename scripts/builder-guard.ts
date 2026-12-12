// npm run builder:guard — prints "GO", "GO resume <item>" or "STOP <reason>" for today's build run.
// npm run builder:log -- <item> <started|merged|parked|waiting|dry-run> [minutes] ["note"] appends to the run log.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { builderGuard, parseRuns, RESULTS } from './lib/builder.ts';

const file = join(process.cwd(), '.toolkit', 'runs.jsonl');
const today = process.env.TOOLKIT_TODAY ?? new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const runs = existsSync(file) ? parseRuns(readFileSync(file, 'utf8')) : [];
const [cmd, item, result, minutes, ...note] = process.argv.slice(2);
if (cmd === 'log') {
  if (!item || !RESULTS.includes(result as never)) throw new Error(`usage: npm run builder:log -- <item> <${RESULTS.join('|')}> [minutes] ["note"]`);
  const run = { date: today, item, result, ...(minutes && /^\d+$/.test(minutes) ? { minutes: Number(minutes) } : {}), ...(note.length ? { note: note.join(' ').slice(0, 300) } : {}) };
  appendFileSync(file, `${JSON.stringify(run)}\n`);
  console.log(`Logged ${item} ${result}`);
} else {
  const g = builderGuard(today, runs);
  console.log(g.go ? (g.resume ? `GO resume ${g.resume}` : 'GO') : `STOP ${g.reason}`);
}
