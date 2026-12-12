---
name: repo-readiness-audit
description: >-
  Scores a repo for agent readiness and writes the AGENTS.md it is missing. Use when the user asks how ready a repository is for coding agents, wants an AGENTS.md or agent instructions written, or is preparing a repository for agent use.
---

# Repo readiness audit

Score the repository, then write its missing AGENTS.md. Work from the repository root.

## 1. Score it

Run `node <this skill's directory>/scripts/audit.mjs`. Show the user the score, the table and the "Fix first" list exactly as printed.

## 2. Write AGENTS.md if it is missing

Skip this step if AGENTS.md exists; instead, list what the audit says to improve in it.

1. Run `node <this skill's directory>/scripts/audit.mjs --draft` to get a starting AGENTS.md with the detected commands and folders.
2. Replace every `<!-- … -->` placeholder with facts from the code. Read the README, the main manifest, the folders and a few representative source files. Write what an agent can't guess: what the project is, what each folder holds, conventions, and things to never change. If a CLAUDE.md, `.cursorrules` or `.github/copilot-instructions.md` exists, carry its instructions over.
3. Check every command in the draft against the manifest or Makefile. Remove any you can't confirm. Don't run long commands; you may run the test command once if the user agrees.
4. Keep it short: under 150 lines, plain sentences, no marketing.
5. Write it to `AGENTS.md`.
6. If there is no CLAUDE.md, create one containing only the line `@AGENTS.md`, so Claude Code reads the same file. If a CLAUDE.md exists, ask the user before changing it; suggest replacing its content with `@AGENTS.md` once AGENTS.md holds everything.

## 3. Show the change

Run the audit again and show the new score next to the old one. Then list the remaining "Fix first" items; don't fix them unless the user asks.

Never change source code, configuration or CI in this skill.
