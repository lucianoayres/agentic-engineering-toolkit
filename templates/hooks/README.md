# __NAME__

__JOB__

What this tool gives your team, in two or three sentences: the problem it removes, what it does about it, and what changes once it is installed. This paragraph is the short answer on the tool page, so keep it between forty and eighty words and write it for an engineering leader.

## Example output

```text
⏺ Bash(git push --force origin main)
  ⎿  Denied by hook: [__SLUG__:force-push] Force-push rewrites shared history.
     Use --force-with-lease, or ask a human.
```

## Install

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install __SLUG__@agentic-engineering-toolkit
```

**Codex**

```sh
codex plugin marketplace add lucianoayres/agentic-engineering-toolkit
codex plugin add __SLUG__@agentic-engineering-toolkit
```

**Offline or pinned.** Download `__SLUG__--v<version>.zip` from the [releases](https://github.com/lucianoayres/agentic-engineering-toolkit/releases), unzip it, and add the folder as a local marketplace: `claude plugin marketplace add ./__SLUG__` (or `codex plugin marketplace add ./__SLUG__`), then install as above.

## Use

1. Install the plugin and start a new agent session.
2. Work as usual. The hook checks every shell command before it runs.
3. When it blocks a command, the agent sees the reason and picks a safer path.

## Configuration

Rules live in `hooks/rules.mjs` (`RULES`): an id, a pattern and the reason shown to the agent.

## Rolling it out to a team

Add the plugin to your shared agent settings so the rules apply to every session. See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It only checks shell commands, not file edits.
- It isn't a sandbox: it stops known risky commands, not every possible one.
- It doesn't log or send anything.

## Compatibility

Works with Claude Code and Codex (both run plugin hooks). Needs Node.js 20 or later. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
