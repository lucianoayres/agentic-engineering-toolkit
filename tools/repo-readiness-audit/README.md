# Repo readiness audit

Scores a repo for agent readiness and writes the AGENTS.md it is missing.

Agents do their best work in repositories that tell them how to build, test and behave. This skill checks ten things that make the difference, shows what to fix first, and writes the AGENTS.md from the code itself: the real commands, what each folder holds, and the conventions an agent can't guess.

## Example output

Run on a fresh clone of [Express](https://github.com/expressjs/express):

```text
# Agent readiness: 55/100 (D)

Repository: express · JavaScript · 216 files

| Check | Score | Finding |
|---|---|---|
| Agent brief | 0/20 | No AGENTS.md or other agent instructions |
| Brief is short and gives the commands | 0/10 | No brief to check |
| Tests an agent can run | 15/15 | `npm test` |
| Linter or formatter | 10/10 | .editorconfig, .eslintrc.yml; `npm run lint` |
| Type checking | 0/5 | No type checker configured |
| Continuous integration | 10/10 | .github/workflows/ci.yml, .github/workflows/codeql.yml |
| Reproducible setup | 5/10 | no lockfile; runtime pinned |
| Secrets kept out of the repo | 5/10 | .env is not in .gitignore; no credential files committed |
| README explains setup | 5/5 | Readme.md has setup instructions |
| No huge files in the repo | 5/5 | No files over 5 MB |

## Fix first

1. Add an AGENTS.md: what the repo is, the commands, the layout and the rules. (+20)
2. Add a type checker (mypy, pyright, TypeScript) so agents get fast feedback on mistakes. (+5)
3. Commit the lockfile so every agent gets the same dependencies. (+5)
```

Claude Code then wrote a 39-line AGENTS.md and a one-line CLAUDE.md. The score went to 85/100 (B). An excerpt:

```markdown
## Commands

npm install        # install dependencies
npm test           # mocha: test/ and test/acceptance/ (uses --check-leaks)
npm run lint       # eslint .

## Rules

- Add or update a test in `test/` for every behavior change. Name the file after the API under test.
- Code is CommonJS with `'use strict'`. Don't introduce ESM, TypeScript or transpilation in `lib/`.
- `package-lock.json` is gitignored on purpose. Don't commit it.
```

## Install

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install repo-readiness-audit@agentic-engineering-toolkit
```

**Codex**

```sh
codex plugin marketplace add lucianoayres/agentic-engineering-toolkit
codex plugin add repo-readiness-audit@agentic-engineering-toolkit
```

**Offline or pinned.** Download `repo-readiness-audit--v<version>.zip` from the [releases](https://github.com/lucianoayres/agentic-engineering-toolkit/releases), unzip it, and add the folder as a local marketplace: `claude plugin marketplace add ./repo-readiness-audit` (or `codex plugin marketplace add ./repo-readiness-audit`), then install as above.

## Use

1. Open your agent at the root of a repository.
2. Ask: "Audit this repo for agent readiness."
3. Read the score and review the AGENTS.md it wrote. It never overwrites an existing AGENTS.md, and it asks before it changes an existing CLAUDE.md.

The script also runs on its own, for a quick score or in CI:

```sh
node skills/repo-readiness-audit/scripts/audit.mjs [dir]           # the report
node skills/repo-readiness-audit/scripts/audit.mjs [dir] --json    # for scripts and dashboards
node skills/repo-readiness-audit/scripts/audit.mjs [dir] --draft   # a starting AGENTS.md
```

### The ten checks

| Check | Points | Full marks when |
|---|---|---|
| Agent brief | 20 | AGENTS.md exists (15 for CLAUDE.md or another agent file alone) |
| Brief is short and gives the commands | 10 | Under 300 lines, says how to test, shows commands |
| Tests an agent can run | 15 | One command runs the tests |
| Linter or formatter | 10 | A config and a command to run it |
| Type checking | 5 | A typed language or a type checker |
| Continuous integration | 10 | CI runs on the repository |
| Reproducible setup | 10 | A committed lockfile and a pinned runtime version |
| Secrets kept out of the repo | 10 | `.env` is ignored and no credential files are committed |
| README explains setup | 5 | A README with an install, setup or usage section |
| No huge files in the repo | 5 | No committed file over 5 MB |

Grades: A from 90, B from 75, C from 60, D from 40. Commands are detected for JavaScript and TypeScript (npm, pnpm, yarn, bun), Python (pip, uv, poetry), Go, Rust, Java, Kotlin, Ruby, .NET and Makefile targets.

## Configuration

None. The audit skips dependency and build folders (`node_modules`, `dist`, `build`, `target`, `.venv`, `vendor`). In a git repository it reads the file list from git, so ignored files never count.

## Rolling it out to a team

1. Run the script with `--json` across your repositories to see where agents will struggle and which teams to help first.
2. Have each team run the skill in their repositories and review the AGENTS.md in a pull request, like any other change.
3. Re-run it from time to time. A score that drops usually means the brief no longer matches the code.

See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It doesn't run your build or tests, and it changes nothing except writing AGENTS.md (and CLAUDE.md when there is none).
- It doesn't fix the other findings unless you ask the agent to.
- It doesn't judge code quality. It checks what an agent needs to work in the repository.
- It doesn't send anything anywhere.

## Compatibility

Works with Claude Code and Codex. Needs Node.js 20 or later. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
