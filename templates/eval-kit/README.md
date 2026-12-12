# __NAME__

__JOB__

What this tool gives your team, in two or three sentences: the problem it removes, what it does about it, and what changes once it is installed. This paragraph is the short answer on the tool page, so keep it between forty and eighty words and write it for an engineering leader.

## Example output

```text
1/1 cases passed.

| Case | Result | Problems |
|---|---|---|
| greets-by-name | pass |  |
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

1. Install the plugin and open your agent in the project you want to test.
2. Ask: "Run the __SLUG__ evals against `claude -p`" (or your own command).
3. Read the table; failed cases come with the reason.

## Configuration

Cases are JSON files in `skills/__SLUG__/cases/`: an `id`, an `input`, and `expect` with `contains` and `not_contains` lists. Add your own next to them. `--timeout` sets seconds per case (default 120).

## Rolling it out to a team

Run the same command in CI on every prompt or model change. See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It grades by text matching, not by a model judge.
- It sends cases only to the command you give it.

## Compatibility

Works with Claude Code and Codex. Needs Node.js 20 or later. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
