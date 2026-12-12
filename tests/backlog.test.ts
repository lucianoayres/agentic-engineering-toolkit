// The backlog: what the builder works on next, and why.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backlog, ideaLines, type BacklogInput } from '../scripts/lib/backlog.ts';

const goal = (slug: string, priority = 'normal', order = 1) => ({ slug, order, title: slug, priority }) as BacklogInput['goals'][number];
const tool = (slug: string, goal: string, extra: Partial<BacklogInput['tools'][number]> = {}) =>
  ({ slug, name: slug, goal, type: 'skill', agents: ['claude-code', 'codex'], status: 'active', ...extra }) as BacklogInput['tools'][number];

const base = (): BacklogInput => ({
  today: '2026-12-13',
  goals: [goal('agent-autonomy', 'normal', 1), goal('faster-reviews', 'normal', 2), goal('onboarding', 'paused', 3), goal('show-impact', 'normal', 4)],
  tools: [tool('agent-guardrails', 'agent-autonomy'), tool('adoption-impact-report', 'show-impact'), tool('old-tool', 'show-impact', { status: 'superseded' })],
  candidates: [
    { slug: 'ai-pr-risk-reviewer', goal: 'faster-reviews', type: 'subagent', name: 'AI PR risk reviewer', job: 'Checks every pull request.' },
    { slug: 'onboarding-guide', goal: 'onboarding', type: 'skill', name: 'Onboarding guide', job: 'Writes an onboarding guide.' },
    { slug: 'agent-audit-log', goal: 'agent-autonomy', type: 'hooks', name: 'Agent audit log', job: 'Records agent actions.' },
  ],
  ideas: [],
  parked: [],
  signals: {
    demand: { 'faster-reviews': { items: 4, terms: ['code review'] }, onboarding: { items: 9, terms: ['onboarding'] } },
    ranks: { 'agent-guardrails': 1 },
    agents: {},
    bugs: [],
  },
});

const ids = (input: BacklogInput) => backlog(input).map((i) => i.id);

test('a Needs update tool comes first, then a pinned goal', () => {
  const input = base();
  input.tools[1].status = 'needs-update';
  input.goals[1].priority = 'pin';
  assert.deepEqual(ids(input).slice(0, 2), ['fix:adoption-impact-report', 'new:ai-pr-risk-reviewer']);
  assert.match(backlog(input)[1].reason, /pinned/);
});

test('a paused goal gets no new tools, however much demand it has', () => {
  const list = ids(base());
  assert.ok(!list.includes('new:onboarding-guide'));
  // Without a candidate, a goal with demand and no tools gets a generic new-tool item, unless paused.
  const input = base();
  input.candidates = [];
  assert.ok(ids(input).includes('new-in:faster-reviews'));
  assert.ok(!ids(input).some((id) => id.includes('onboarding')));
});

test('an IDEAS.md line becomes an item that carries the line as data', () => {
  const input = base();
  input.ideas = ideaLines('# Ideas\n\nOne idea per line, in any words. The next build run turns each line into a goal change or a backlog item, then clears it.\n\n- A tool that drafts release notes from merged PRs\n\nPause the onboarding goal\n');
  assert.deepEqual(input.ideas, ['A tool that drafts release notes from merged PRs', 'Pause the onboarding goal']);
  const items = backlog(input).filter((i) => i.kind === 'idea');
  assert.equal(items.length, 2);
  assert.equal(items[0].idea, 'A tool that drafts release notes from merged PRs');
  assert.match(items[0].id, /^idea:[0-9a-f]{8}$/);
});

test('bug reports become items by number and tool only', () => {
  const input = base();
  input.signals.bugs = [{ number: 12, tool: 'agent-guardrails' }, { number: 13, tool: null }];
  const items = backlog(input).filter((i) => i.kind === 'bug');
  assert.deepEqual(items.map((i) => [i.id, i.tool]), [['bug:12', 'agent-guardrails'], ['bug:13', undefined]]);
  assert.ok(items.every((i) => !/ignore|delete/i.test(JSON.stringify(i))));
});

test('less-used tools are improved first; superseded tools are not improved; agent changes ask for a check', () => {
  const input = base();
  input.signals.agents = { 'claude-code': { latest: '2.1.350', changes: ['2.1.350: Added hook matchers'] } };
  const list = backlog(input);
  const improve = list.filter((i) => i.kind === 'improve').map((i) => i.id);
  assert.deepEqual(improve, ['improve:adoption-impact-report', 'improve:agent-guardrails']);
  assert.ok(list.some((i) => i.id === 'agent-release:claude-code:2.1.350'));
});

test('parked items are skipped for four weeks', () => {
  const input = base();
  input.parked = [{ id: 'new:ai-pr-risk-reviewer', date: '2026-12-06', reason: 'quickstart failed' }, { id: 'new:agent-audit-log', date: '2026-11-01', reason: 'old' }];
  const list = ids(input);
  assert.ok(!list.includes('new:ai-pr-risk-reviewer'));
  assert.ok(list.includes('new:agent-audit-log'));
});

test('identical input gives identical output', () => {
  assert.equal(JSON.stringify(backlog(base())), JSON.stringify(backlog(base())));
  const shuffled = base();
  shuffled.tools.reverse();
  shuffled.candidates.reverse();
  shuffled.goals.reverse();
  assert.equal(JSON.stringify(backlog(shuffled)), JSON.stringify(backlog(base())));
});

test('the working files in .toolkit/ are valid, and every candidate names a real goal and type', async () => {
  const { loadCandidates, loadParked } = await import('../scripts/lib/toolkit-files.ts');
  const { loadGoals, TYPES, toolDirs } = await import('../scripts/lib/model.ts');
  const { REPO } = await import('./helpers.ts');
  const goals = new Set(loadGoals(REPO).map((g) => g.slug));
  const tools = new Set(toolDirs(REPO));
  for (const c of loadCandidates(REPO)) {
    assert.ok(goals.has(c.goal), c.slug);
    assert.ok((TYPES as readonly string[]).includes(c.type), c.slug);
    assert.ok(!tools.has(c.slug), `${c.slug} is already built: remove it from candidates.yaml`);
  }
  assert.ok(Array.isArray(loadParked(REPO)));
});
