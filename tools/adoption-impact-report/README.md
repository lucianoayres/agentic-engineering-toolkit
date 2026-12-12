# Adoption impact report

Reads git and pull request history and reports cycle time, rework and reverts before and after AI adoption.

The numbers come from data you already have: your repository's history. The report compares equal windows on either side of the date your team started using coding agents. Your agent then explains what moved and what else might explain it. You get an answer about AI's impact without surveys, dashboards or a vendor.

## Example output

Run on a clone of the [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk), with no adoption date given:

```text
# AI adoption impact: python-sdk

Comparing the 90 days before and after 2025-01-03 (first commit adding CLAUDE.md) on `origin/main`: 74 changes before, 97 after.

| Metric | Before (2024-10-05 → 2025-01-03) | After (2025-01-03 → 2025-04-03) | Change |
|---|---|---|---|
| Changes merged per week | 5.8 | 7.5 | +31% |
| Median cycle time (n=58 / 24) | 2.2 h | 46.9 h | ×20.9 |
| Median change size (lines) | 12 | 25 | +108% |
| Reverts (% of changes) | 0% | 1% | +1 pts |
| Rework (% of changes touching code changed in the prior 21 days) | 82.4% | 68% | −14.4 pts |
| Active authors | 3 | 25 | ×8.3 |
| AI-written or co-written commits | 0.7% | 0.7% | 0 pts |

Cycle time: first commit on the branch → merge (merge commits only). Bots are excluded.
```

Claude Code's reading of it, abridged:

```text
- Throughput rose modestly. Merges went from 5.8 to 7.5 a week (+31%), and rework fell
  from 82.4% to 68%.
- Cycle time got much worse. The median went from 2.2 h to 46.9 h, but the "after" sample
  is small (n=24 against 58).
- Authors went from 3 to 25, which probably explains most of this: more review rounds,
  slower merges and larger changes.
- The data doesn't show AI use changing. AI-attributed commits are 0.7% in both windows,
  so the CLAUDE.md date may not be an adoption boundary at all.

Next: find out when agents actually came into use, then re-run with --adoption YYYY-MM-DD.
```

## Install

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install adoption-impact-report@agentic-engineering-toolkit
```

**Codex**

```sh
codex plugin marketplace add lucianoayres/agentic-engineering-toolkit
codex plugin add adoption-impact-report@agentic-engineering-toolkit
```

**Offline or pinned.** Download `adoption-impact-report--v<version>.zip` from the [releases](https://github.com/lucianoayres/agentic-engineering-toolkit/releases), unzip it, and add the folder as a local marketplace: `claude plugin marketplace add ./adoption-impact-report` (or `codex plugin marketplace add ./adoption-impact-report`), then install as above.

## Use

1. Open your agent in a repository with at least a few months of history. A fresh `git fetch` keeps the default branch current.
2. Ask: "Did adopting AI agents change how this team delivers? We started around March 2026." Leave the date out and the tool detects it.
3. Read the table and the agent's explanation, then check its suggested next step.

The script also runs on its own:

```sh
node skills/adoption-impact-report/scripts/report.mjs [dir] [--adoption YYYY-MM-DD] [--json]
```

### The metrics

| Metric | How it's measured |
|---|---|
| Changes merged per week | Commits on the default branch's first-parent history: one per merged pull request or direct commit |
| Median cycle time | From the first commit on a branch to its merge (merge commits). With `--github`: from pull request opened to merged |
| Median change size | Lines added and removed per change, not counting lockfiles, build output and snapshots |
| Reverts | Changes that revert an earlier one |
| Rework | Changes that touch code changed by another change in the previous 21 days |
| Active authors | People with at least one change in the window |
| AI-written or co-written commits | Commits authored by an AI agent, or with an AI agent in a `Co-authored-by` trailer (Claude, Codex, Copilot, Cursor, Gemini, Devin and others) |

The adoption date, when not given, is the first commit adding an agent instructions file (AGENTS.md, CLAUDE.md, `.claude/`, `.cursor/`, `.github/copilot-instructions.md`). Without one, it's the first AI co-authored commit.

## Configuration

| Option | Default | Meaning |
|---|---|---|
| `--adoption YYYY-MM-DD` | detected | When the team started using AI agents |
| `--window DAYS` | `90` | Length of each window. When less time has passed since adoption, both windows shrink to match |
| `--branch REF` | the remote's default branch | Branch to analyze |
| `--github` | off | Read pull request dates with the GitHub CLI (`gh`, logged in). Use it for squash-merge repositories, where git has no branch history |
| `--prs-file FILE` | — | The same, from a saved `gh pr list --json number,createdAt,mergedAt,additions,deletions` output |
| `--include-bots` | off | Count Dependabot, Renovate and other bots |
| `--json` | off | Machine-readable output |

## Rolling it out to a team

1. Run it on the few repositories where adoption started first, with the real adoption date from each team.
2. Share the table together with what the team says about where agents help. The numbers show where something changed; the engineers explain why.
3. Re-run it each quarter with the same window to follow the trend. `--json` output drops into a spreadsheet or dashboard.

See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It doesn't prove cause and effect. Team size, releases and project phase change too, and the report and the agent point these out.
- It doesn't rank or compare individual engineers.
- Without `--github` it reads only your local repository and sends nothing anywhere. With `--github`, only the GitHub CLI's request for pull request dates leaves your machine.
- It doesn't change any files.

## Compatibility

Works with Claude Code and Codex. Needs Node.js 20 or later and git; `--github` also needs the [GitHub CLI](https://cli.github.com/). Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
