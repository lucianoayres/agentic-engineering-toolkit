// npm run backlog [-- --json] — the ranked backlog with the reason for each item, from the goals,
// tools, .toolkit/ files, IDEAS.md and .toolkit/signals.json (run `npm run signals` to refresh it).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { backlog, ideaLines } from './lib/backlog.ts';
import { loadGoals, loadTools, sortedGoals, sortedTools } from './lib/model.ts';
import { loadCandidates, loadParked, loadSignals } from './lib/toolkit-files.ts';

const root = process.cwd();
const signals = loadSignals(root);
const items = backlog({
  today: process.env.TOOLKIT_TODAY ?? new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10),
  goals: sortedGoals(loadGoals(root)),
  tools: sortedTools(loadTools(root)),
  candidates: loadCandidates(root),
  ideas: existsSync(join(root, 'IDEAS.md')) ? ideaLines(readFileSync(join(root, 'IDEAS.md'), 'utf8')) : [],
  parked: loadParked(root),
  signals: { demand: signals?.demand ?? {}, ranks: signals?.ranks ?? {}, agents: signals?.agents ?? {}, bugs: signals?.bugs ?? [] },
});
if (process.argv.includes('--json')) console.log(JSON.stringify(items, null, 2));
else {
  if (!signals) console.log('(no .toolkit/signals.json yet: demand, ranks, releases and bugs are empty)\n');
  items.forEach((i, n) => console.log(`${String(n + 1).padStart(2)}. [${i.score}] ${i.id}\n    ${i.reason}`));
}
