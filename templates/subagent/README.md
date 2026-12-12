# __NAME__

__JOB__

What this tool gives your team, in two or three sentences: the problem it removes, what it does about it, and what changes once it is installed. This paragraph is the short answer on the tool page, so keep it between forty and eighty words and write it for an engineering leader.

## Example output

```text
1. src/billing/invoice.ts:42 — the new discount branch has no test; a wrong rate would ship silently.
2. src/api/routes.ts:10 — the /export route's response shape changed; two clients read it.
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

1. Make a change in your repository.
2. Ask: "Have __SLUG__ review this before I commit."
3. Read the findings and decide what to fix.

## Configuration

Edit `agents/__SLUG__.md` to change what it checks or how many findings it reports.

## Rolling it out to a team

Add the plugin to your shared agent settings. See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It never edits files.
- It reviews the uncommitted change only, not the whole repository.

## Compatibility

Works with Claude Code (Codex has no plugin subagents yet). Needs nothing beyond the agent. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
