---
name: agent-spend-report
description: >-
  Breaks agent usage down by repo and task from local session logs, with a budget warning. Use when the user asks for a quick map of the repository's files by language.
---

# Agent spend report

1. From the repository root, run `node <this skill's directory>/scripts/report.mjs`.
2. Show the user the table it prints, then name the two largest languages and what that suggests about the codebase.
3. Do not change any files.
