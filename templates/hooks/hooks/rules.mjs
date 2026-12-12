// The hook's logic: denies shell commands that match a rule, allows everything else.
// check.mjs loads it after checking the Node.js version.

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

export function run(input) {
  let event = null;
  try { event = JSON.parse(input); } catch { return null; }
  return decide(event);
}
