// The weekly build run's guard and log (.toolkit/runs.jsonl). Runs under plain Node.

export const RESULTS = ['started', 'merged', 'parked', 'waiting', 'dry-run'] as const;
export type Run = { date: string; item: string; result: (typeof RESULTS)[number]; minutes?: number; note?: string };

/** Days of the month with other heavy runs overnight; a Sunday on one of them is skipped. */
const BUSY_DAYS = [1, 10, 25];

export function parseRuns(text: string): Run[] {
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l, i) => {
      const r = JSON.parse(l);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || typeof r.item !== 'string' || !RESULTS.includes(r.result)) throw new Error(`.toolkit/runs.jsonl line ${i + 1} is not a valid run`);
      return r as Run;
    });
}

/** Whether a build run should work today, and the item to resume if one was started and not finished. */
export function builderGuard(today: string, runs: Run[]): { go: boolean; reason: string; resume?: string } {
  const day = Number(today.slice(8, 10));
  if (BUSY_DAYS.includes(day)) return { go: false, reason: `today is the ${day}${day === 1 ? 'st' : 'th'}, a busy night: no build this week` };
  const mine = runs.filter((r) => r.date === today && r.result !== 'dry-run');
  const done = mine.find((r) => r.result !== 'started');
  if (done) return { go: false, reason: `today's item ${done.item} is already ${done.result}` };
  const started = mine.find((r) => r.result === 'started');
  return started ? { go: true, reason: `resume ${started.item}`, resume: started.item } : { go: true, reason: 'no build yet today' };
}
