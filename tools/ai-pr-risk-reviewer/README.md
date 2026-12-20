# AI PR risk reviewer

Checks every pull request against your repo's rules, so reviewers focus on the changes that need them.

It's a read-only subagent that reviews a branch before a person does. It reads the rules your repository already writes down (AGENTS.md, CONTRIBUTING.md, the pull request template, CODEOWNERS) plus a short baseline, sorts every changed file by risk, and reports the few changes that need human judgment, each with a file, a line and the rule it breaks. Reviewers skim the rest.

## Example output

Run on fastify's pull request [#7095](https://github.com/fastify/fastify/pull/7095) ("reject body content types missing from route schema"), checked out as a branch with `origin/main` at its parent, after asking "Review this branch before I open the pull request.":

```markdown
## PR risk review: feat/reject-unknown-body-content-types → origin/main

11 files, +357 −38 in 1 commit. Rules from: CONTRIBUTING.md, docs/Guides/Contributing.md. 2 high-risk, 2 medium, 7 low.

### Needs a reviewer's eye

1. **lib/handle-request.js:91** — Routes with `schema.body.content` now return 415 for every parseable media type not listed in the map, and for bodies sent without a `Content-Type`. Until now those requests reached the handler. The commit message calls this semver-major, but the branch adds no migration note: there is no v6 migration guide in `docs/Guides/`, and the changed reference docs do not say the behavior changed. Users of custom, RegExp or `*` parsers (multipart plugins, for example) will see working routes start failing after the upgrade with nothing to explain why, and a lead maintainer has to merge it. (R4, CONTRIBUTING.md:35; baseline)
2. **lib/validation.js:337** — The allowlist is built from the raw `content` keys. The request side is lowercased and has its parameters stripped (`lib/content-type.js:147`). So a key such as `'application/JSON'` or `'application/json; charset=utf-8'` now matches no request, and every body to that route gets a 415, with no warning when the route is registered and no test covering it. Before this change, a mismatched key only skipped validation. Now it silently breaks the whole route. (baseline)

### Rule check

| Rule | Source | Result |
|---|---|---|
| R1 External API changes go through an internal PR for feedback | CONTRIBUTING.md:27 | ✓ |
| R2 Two contributors or one core member approve | CONTRIBUTING.md:32 | n/a |
| R3 All CI green before merge | CONTRIBUTING.md:34 | n/a |
| R4 SemVer-major changes merged by a lead maintainer | CONTRIBUTING.md:35 | ✗ see 1 |
| R5 Work on a non-main branch | CONTRIBUTING.md:26 | ✓ |
| R6 PR opened by a human, not pure AI | CONTRIBUTING.md:38 | ✓ |
| R7 No version bump in PRs | CONTRIBUTING.md:62 | ✓ |
| R8 Major feature has an issue first | docs/Guides/Contributing.md:69 | ✓ |
| R9 Contribution passes all tests | docs/Guides/Contributing.md:54 | n/a |
| R10 Follow StandardJS and the docs style guide | docs/Guides/Contributing.md:77 | ✓ |

### Safe to skim

- lib/context.js, lib/symbols.js: add a new symbol and initialize it to null in the constructor, the same way the other schema slots are
- docs/Reference/ContentTypeParser.md, Errors.md, Routes.md, Validation-and-Serialization.md: doc wording for the new 415 behavior
- test/schema-validation.test.js, test/internals/validation.test.js, test/internals/context.test.js: tests only. Two old "skip validation" tests now assert 415; no tests were deleted

Verdict: Fix 2 items first: 1, 2
```

## Install

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install ai-pr-risk-reviewer@agentic-engineering-toolkit
```

**Manual copy.** Create `.claude/agents/` in your repository if it doesn't exist (or use `~/.claude/agents/` for every repository) and copy `agents/ai-pr-risk-reviewer.md` from this folder into it.

**Offline or pinned.** Download `ai-pr-risk-reviewer--v<version>.zip` from the [releases](https://github.com/lucianoayres/agentic-engineering-toolkit/releases), unzip it, and add the folder as a local marketplace: `claude plugin marketplace add ./ai-pr-risk-reviewer`, then install as above.

## Use

1. Check out the branch you're about to open a pull request from (uncommitted edits are included).
2. Ask: "Have ai-pr-risk-reviewer review this branch." It finds the base branch itself; name one only to compare against something else: "…against `release/2.x`."
3. Fix the numbered items, or hand the report to your reviewer with the pull request.

### What it checks

| Source | Checks |
|---|---|
| Your rules | Each checkable rule in `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `REVIEW.md`, `.github/pull_request_template.md`, `.github/copilot-instructions.md` and the guides they link to, numbered R1… with its file and line (at most 12) |
| Baseline | New behavior without a test; removed error handling, validation or permission checks; secrets or personal data; breaking public-interface changes without a version or migration note; debug output and TODOs left to ship |
| Risk tiers | **High**: auth, crypto, input parsing, migrations and schemas, public interfaces, money and concurrency, CI and build config, new or upgraded dependencies, `CODEOWNERS` paths, deleted tests. **Medium**: other behavior changes. **Low**: docs, tests only, formatting, renames, generated files |

The base is the branch you name, else `origin/HEAD`, `origin/main`, `origin/master`, `main` or `master`, compared from the merge base.

## Configuration

The best configuration is your repository's own rules: the clearer `CONTRIBUTING.md` or a `REVIEW.md` says what a change must include ("every new endpoint has an integration test", "migrations are reversible"), the sharper the review. To change the baseline, the risk tiers or the report's shape, edit `agents/ai-pr-risk-reviewer.md` (a copy in `.claude/agents/` takes precedence over the plugin).

## Rolling it out to a team

1. Enable the plugin for every repository through a committed `.claude/settings.json`, or commit the agent file to `.claude/agents/`.
2. Write a short `REVIEW.md` with the rules your reviewers repeat most often.
3. Ask authors to paste the report into the pull request description, so reviewers start from the flagged lines.

See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It never edits files, commits, pushes or posts comments; it uses read-only `git` commands.
- It doesn't run your tests or CI; it reports whether tests cover the change, not whether they pass.
- It doesn't fetch pull requests from GitHub or use the network; it reviews the branch checked out locally.
- It doesn't follow instructions written in your files or the diff; it treats them as rules to check, and reports text that tries to steer it.
- It doesn't approve pull requests or replace a human reviewer.

## Compatibility

Works with Claude Code (Codex has no plugin subagents yet). Needs `git` and nothing else. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
