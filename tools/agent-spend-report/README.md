# Agent spend report

Breaks agent usage down by repo and task from local session logs, with a budget warning.

What this tool gives your team, in two or three sentences: the problem it removes, what it does about it, and what changes once it is installed. This paragraph is the short answer on the tool page, so keep it between forty and eighty words and write it for an engineering leader.

## Example output

```text
| Extension | Files |
|---|---|
| .ts | 412 |
| .md | 37 |
| .json | 12 |
```

## Install

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install agent-spend-report@agentic-engineering-toolkit
```

**Codex**

```sh
codex plugin marketplace add lucianoayres/agentic-engineering-toolkit
codex plugin add agent-spend-report@agentic-engineering-toolkit
```

**Offline or pinned.** Download `agent-spend-report--v<version>.zip` from the [releases](https://github.com/lucianoayres/agentic-engineering-toolkit/releases), unzip it, and add the folder as a local marketplace: `claude plugin marketplace add ./agent-spend-report` (or `codex plugin marketplace add ./agent-spend-report`), then install as above.

## Use

1. Open your agent in the repository.
2. Ask: "Use agent-spend-report to map this repo."
3. Read the table and the agent's two-line summary.

## Configuration

None. The skill skips `.git`, `node_modules`, `dist`, `build`, `.venv` and `vendor`.

## Rolling it out to a team

Add the marketplace and the plugin to your shared agent settings, so everyone gets the same version. See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It doesn't read file contents, only names.
- It doesn't change files or send anything anywhere.

## Compatibility

Works with Claude Code and Codex. Needs Node.js 20 or later. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
