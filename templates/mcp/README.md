# __NAME__

__JOB__

What this tool gives your team, in two or three sentences: the problem it removes, what it does about it, and what changes once it is installed. This paragraph is the short answer on the tool page, so keep it between forty and eighty words and write it for an engineering leader.

## Example output

```text
⏺ __SLUG__ - list_files (MCP)(dir: "src")
  ⎿  api/
     billing/
     index.ts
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

1. Install the plugin and start a new agent session in your repository.
2. Ask a question the server's tools can answer, for example "List the files in src with __SLUG__."
3. The agent calls the local server; nothing leaves your machine.

## Configuration

The server's tools are defined in `server/index.mjs` (`TOOLS`).

## Rolling it out to a team

Add the plugin to your shared agent settings. See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It runs only on your machine, over stdio; it opens no ports.
- It can't read outside the repository.

## Compatibility

Works with Claude Code and Codex (both load plugin MCP servers). Needs Node.js 20 or later. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
