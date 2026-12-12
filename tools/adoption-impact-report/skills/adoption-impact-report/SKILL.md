---
name: adoption-impact-report
description: >-
  Reads git and pull request history and reports cycle time, rework and reverts before and after AI adoption. Use when the user asks whether AI or coding agents changed how fast or how well a team delivers, wants before-and-after delivery metrics, or needs numbers on AI impact for leadership.
---

# Adoption impact report

Compare delivery metrics before and after AI adoption, from the repository's own history. Work from the repository root.

1. Ask the user when the team started using AI coding agents, unless they said. If they don't know, the script detects it: the first commit adding AGENTS.md or CLAUDE.md, else the first AI co-authored commit.
2. Run `node <this skill's directory>/scripts/report.mjs [--adoption YYYY-MM-DD]`.
   - If the report shows cycle time as n/a and the repository is on GitHub, the team probably squash-merges. Ask the user whether to add `--github`, which uses their logged-in GitHub CLI to read pull request dates. Don't use `--github` without asking.
   - `--window DAYS` changes the comparison length (default 90). `--branch REF` picks another branch.
3. Show the report exactly as printed.
4. Then explain it in at most five short bullets: what improved, what got worse, and what may explain each. Point out the obvious confounders you can see in the numbers, such as a change in the number of active authors or a very small sample.
5. End with one suggestion for what to look at next, for example asking engineers where agents help most, or re-running the report for one team's folder with `--branch`.

Never present the numbers as proof that AI caused a change. Never change files in this skill.
