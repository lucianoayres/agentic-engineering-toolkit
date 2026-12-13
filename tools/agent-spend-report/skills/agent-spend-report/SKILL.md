---
name: agent-spend-report
description: >-
  Breaks agent usage down by repo and task from local session logs, with a budget warning. Use when the user asks where their Claude Code or Codex tokens go, which repositories or kinds of work use the most, how close they are to a token or cost budget, or wants usage numbers to share with their team.
---

# Agent spend report

Report token usage from the session logs Claude Code and Codex keep on this machine.

1. Ask what period and budget matter, unless the user said. Default: the last 30 days, no budget.
2. Run `node <this skill's directory>/scripts/report.mjs` with:
   - `--days N` for the last N days, or `--month YYYY-MM` for a calendar month (the current month also projects the month-end total).
   - `--budget AMOUNT` in tokens, such as `400M`.
   - `--prices FILE` only if the user has a price file with their rates; the budget is then in that currency. Never invent prices.
   - `--claude-dir DIR` or `--codex-dir DIR` if the logs are somewhere other than `~/.claude/projects` and `~/.codex/sessions`.
3. Show the report exactly as printed.
4. Then explain it in at most four short bullets: where most tokens go, which kinds of task cost the most per session, and, with a budget, what is driving the warning.
5. End with one concrete suggestion, such as moving a kind of task to a smaller model or setting a per-repository budget.

Task kinds are a keyword reading of each session's first prompt; say so if a number depends on it. Never print or quote the user's prompts from the logs. Never change files in this skill.
