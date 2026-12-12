#!/usr/bin/env node
// PreToolUse hook: reads the pending tool call as JSON on stdin and denies shell
// commands that match a rule. Prints nothing (allows) otherwise. Never throws: a
// malformed event is allowed, so a hook bug can't block the agent's work.
import { readFileSync } from 'node:fs';

export const RULES = [
  { id: 'force-push', pattern: /\bgit\s+push\b(?=.*\s(--force|-f)(\s|$))(?!.*--force-with-lease)/, reason: 'Force-push rewrites shared history. Use --force-with-lease, or ask a human.' },
];

export function decide(event) {
  const command = event?.tool_input?.command;
  if (typeof command !== 'string') return null;
  const hit = RULES.find((r) => r.pattern.test(command));
  if (!hit) return null;
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `[__SLUG__:${hit.id}] ${hit.reason}`,
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let event = null;
  try { event = JSON.parse(readFileSync(0, 'utf8')); } catch { /* allow */ }
  const out = decide(event);
  if (out) process.stdout.write(JSON.stringify(out));
}
