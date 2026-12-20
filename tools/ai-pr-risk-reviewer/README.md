# AI PR risk reviewer

Checks every pull request against your repo's rules, so reviewers focus on the changes that need them.

It's a read-only subagent that reviews a branch before a person does. It reads the rules your repository already writes down (AGENTS.md, CONTRIBUTING.md, the pull request template, CODEOWNERS) plus a short baseline, sorts every changed file by risk, and reports the few changes that need human judgment, each with a file, a line and the rule it breaks. Reviewers skim the rest.

## Example output

Run on fastify's pull request [#7095](https://github.com/fastify/fastify/pull/7095) ("reject body content types missing from route schema"), checked out as a branch with `origin/main` at its parent, after asking "Review this branch before I open the pull request.":

```markdown
## PR risk review: feat/reject-unknown-body-content-types → origin/main

11 files, +357 −38 in 1 commit. Rules from: CONTRIBUTING.md, docs/Guides/Contributing.md, docs/Guides/Style-Guide.md. 2 high-risk, 2 medium, 7 low.

### Needs a reviewer's eye

1. **lib/validation.js:337**: The allowlist is built from the `schema.body.content` keys exactly as written. The request side (`contentType.mediaType`, checked at lib/handle-request.js:91) is lowercased and stripped to the essence type. So a key like `'Application/JSON'` or `'application/json; charset=utf-8'` can never match, and every request with a body to that route now gets a 415. Before this change such a route still worked: its body just went unvalidated. After it, the whole route is unreachable, and no test covers keys that aren't normalized. Normalize the keys (lowercase, drop parameters) or reject them when the route is registered. (baseline)
2. **lib/handle-request.js:73**: This is a breaking change to the public HTTP behavior. Routes with `schema.body.content` now return 415 for media types that aren't listed but have a parser, and for bodies sent without a `Content-Type` (lines 73 and 91). The commit message says it is SemVer-major, but there is no migration note (docs/Guides has no Migration-Guide-V6.md). Users upgrading from v5 with catch-all, RegExp or custom parsers will start getting 415s, and only the reference docs tell them why. The PR also needs a SemVer-major label so a lead maintainer merges it. (R1, R2, baseline)

### Rule check

| Rule | Source | Result |
|---|---|---|
| R1 External API changes go through a pull request that asks for feedback | CONTRIBUTING.md:27 | ✗ see 2 |
| R2 A lead maintainer must merge SemVer-major changes | CONTRIBUTING.md:35 | ✗ see 2 |
| R3 Don't bump version numbers in pull requests | CONTRIBUTING.md:62 | ✓ |
| R4 A human must open the pull request (no pure-AI contributions) | CONTRIBUTING.md:38 | ✓ if you open it yourself; the commit has an AI co-author trailer |
| R5 All tests must pass before merging | docs/Guides/Contributing.md:54 | ✓ existing tests updated to the new behavior (not run here) |
| R6 Major features start with an issue | docs/Guides/Contributing.md:69 | ✓ references #7095 and supersedes #6957 |
| R7 Follow the prevailing code style (StandardJS) | docs/Guides/Contributing.md:77 | ✓ |
| R8 No contractions in docs | docs/Guides/Style-Guide.md:131 | ✓ |

### Safe to skim

- docs/Reference/ContentTypeParser.md, docs/Reference/Errors.md, docs/Reference/Routes.md, docs/Reference/Validation-and-Serialization.md: docs for the new 415 behavior; they match the code
- test/schema-validation.test.js, test/internals/validation.test.js, test/internals/context.test.js: tests only; two "Skip validation" tests renamed and flipped to expect 415, new tests cover RegExp and catch-all parsers, attachValidation, missing Content-Type, empty bodies and QUERY
- lib/symbols.js, lib/context.js: new symbol, initialized to null on every context so all contexts keep the same shape

Verdict: Fix 2 items first: 1, 2
```

## Install

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install ai-pr-risk-reviewer@agentic-engineering-toolkit
```

**Manual copy.** Copy `agents/ai-pr-risk-reviewer.md` from this folder into your repository's `.claude/agents/` (or `~/.claude/agents/` for every repository).

**Offline or pinned.** Download `ai-pr-risk-reviewer--v<version>.zip` from the [releases](https://github.com/lucianoayres/agentic-engineering-toolkit/releases), unzip it, and add the folder as a local marketplace: `claude plugin marketplace add ./ai-pr-risk-reviewer`, then install as above.

## Use

1. Check out the branch you're about to open a pull request from (uncommitted edits are included).
2. Ask: "Have ai-pr-risk-reviewer review this branch." Name the base if it isn't `main`: "…against `release/2.x`."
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
