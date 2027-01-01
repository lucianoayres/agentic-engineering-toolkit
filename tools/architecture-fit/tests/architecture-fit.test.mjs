import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const md = readFileSync(new URL('../skills/architecture-fit/SKILL.md', import.meta.url), 'utf8');
const [, front, body] = md.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
const description = front.replace(/^[\s\S]*?description: >-\n/, '').replace(/\s+/g, ' ').trim();

test('the skill is named after the tool and its description fits what agents load', () => {
  assert.match(front, /^name: architecture-fit\n/);
  assert.ok(description.length <= 1024, `description is ${description.length} characters; agents cut it at 1024`);
});

test('the description lets an agent pick the skill up when nobody names it', () => {
  assert.match(description, /Use when/);
  assert.match(description, /even if the user never mentions architecture/);
  for (const request of ['add Pix to checkout', 'let customers pause their subscription', 'how should we approach this?']) {
    assert.ok(description.includes(`"${request}"`), `missing the everyday request "${request}"`);
  }
  assert.match(description, /before adding a layer, interface, service or dependency nobody asked for/);
});

test('the description keeps it away from visual design and clear fixes', () => {
  assert.match(description, /Not for visual or UI design, copy edits, or fixes whose expected behavior is clear/);
});

test('the body steps aside when there is nothing to decide, and limits its questions', () => {
  assert.match(body, /continue the task without mentioning this skill/);
  assert.match(body, /at most three questions/i);
  assert.match(body, /just build it/);
});

test('the body forbids passing off guesses, or invented sources, as facts', () => {
  assert.match(body, /Never present a guess about the business as a fact/);
  assert.match(body, /never a role or a person nobody mentioned/);
});

test('the decision note has every field, so each pull request reads the same', () => {
  const note = body.match(/```markdown\n([\s\S]*?)```/)[1];
  for (const field of ['Need', 'Choice', 'Why', 'Not chosen', 'Assumptions', 'Reconsider when']) {
    assert.ok(note.includes(`**${field}:**`), `decision note is missing ${field}`);
  }
});
