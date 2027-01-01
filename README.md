# Agentic Engineering Toolkit

Open-source agent tools to level up your engineering organization.

<!-- generated:badges -->
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![CI](https://github.com/lucianoayres/agentic-engineering-toolkit/actions/workflows/ci.yml/badge.svg)](https://github.com/lucianoayres/agentic-engineering-toolkit/actions/workflows/ci.yml) [![Tools](https://img.shields.io/badge/tools-8-informational.svg)](#tools-by-goal) ![Works with Claude Code and Codex](https://img.shields.io/badge/works%20with-Claude%20Code%20%7C%20Codex-555.svg)
<!-- /generated:badges -->

Each tool does one job for coding agents like Claude Code and Codex: skills, hooks, subagents, local MCP servers, eval kits and CI actions. Every tool in this repo installs with one command, runs on your machine or in your own CI, and gives you a first result in minutes.

## Quick start

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install <tool>@agentic-engineering-toolkit
```

Inside a session, `/plugin marketplace add lucianoayres/agentic-engineering-toolkit` works too, and `/plugin` lets you browse.

**Codex**

```sh
codex plugin marketplace add lucianoayres/agentic-engineering-toolkit
codex plugin add <tool>@agentic-engineering-toolkit
```

**CI actions** are used from a workflow step, pinned to a release tag; each one's README has the snippet.

New here? [Getting started](docs/getting-started.md) takes five minutes.

## Start here

<!-- generated:start-here -->
### [Repo readiness audit](tools/repo-readiness-audit/)

Scores a repo for agent readiness and writes the AGENTS.md it is missing.

```sh
claude plugin install repo-readiness-audit@agentic-engineering-toolkit
```

### [Agent guardrails](tools/agent-guardrails/)

Lets agents work with more autonomy by stopping secret leaks, force-pushes and destructive commands before they run.

```sh
claude plugin install agent-guardrails@agentic-engineering-toolkit
```

### [Adoption impact report](tools/adoption-impact-report/)

Reads git and pull request history and reports cycle time, rework and reverts before and after AI adoption.

```sh
claude plugin install adoption-impact-report@agentic-engineering-toolkit
```
<!-- /generated:start-here -->

## Tools by goal

<!-- generated:catalog -->
### Scale agents across teams

_How do you get every team getting the most out of coding agents?_

| Tool | What it does | Type | Works with |
|---|---|---|---|
| [henshin](https://github.com/lucianoayres/henshin-harness) ↗ | An evolving agent harness: research-backed guidance, a teammate that pushes back, hooks for the basics, and retros that improve it. | Plugin | Claude Code, Codex |
| [Repo readiness audit](tools/repo-readiness-audit/) | Scores a repo for agent readiness and writes the AGENTS.md it is missing. | Skill | Claude Code, Codex |

### Ship faster with confident reviews

_How do you keep reviews fast as agents write more of the code?_

| Tool | What it does | Type | Works with |
|---|---|---|---|
| [AI PR risk reviewer](tools/ai-pr-risk-reviewer/) | Checks every pull request against your repo's rules, so reviewers focus on the changes that need them. | Subagent | Claude Code |

### Give agents more autonomy, safely

_How do you safely give coding agents more autonomy?_

| Tool | What it does | Type | Works with |
|---|---|---|---|
| [Agent guardrails](tools/agent-guardrails/) | Lets agents work with more autonomy by stopping secret leaks, force-pushes and destructive commands before they run. | Hooks | Claude Code, Codex |
| [Claude Code Docker](https://github.com/lucianoayres/claude-code-docker) ↗ | Runs Claude Code in a Docker container with dev tools and Chromium, so agents can work freely on one project and reach nothing else on your machine. | Environment | Claude Code |

### Show the impact

_How much faster are your teams delivering with AI?_

| Tool | What it does | Type | Works with |
|---|---|---|---|
| [Adoption impact report](tools/adoption-impact-report/) | Reads git and pull request history and reports cycle time, rework and reverts before and after AI adoption. | Skill | Claude Code, Codex |

### Get more from every token

_Where does your agent spend create the most value?_

| Tool | What it does | Type | Works with |
|---|---|---|---|
| [Agent spend report](tools/agent-spend-report/) | Breaks agent usage down by repo and task from local session logs, with a budget warning. | Skill | Claude Code, Codex |

### Build the right solution

_How do you get AI to make design choices that fit your business?_

| Tool | What it does | Type | Works with |
|---|---|---|---|
| [Architecture fit](tools/architecture-fit/) | Finds the business facts a change request leaves out, asks only those that matter, and recommends the simplest solution. | Skill | Claude Code, Codex |
<!-- /generated:catalog -->

## Why you can run these at work

- **Runs locally.** Tools run on your machine or in your own CI. No servers, no accounts, no extra API keys.
- **Nothing leaves your machine.** No telemetry and no network access unless a tool's job needs it, and then its README says so. CI blocks any other network call.
- **Easy to audit.** Each tool is one self-contained folder with no runtime dependencies to install. Your security team can read it in one sitting; [security and privacy](docs/security.md) lists what each tool reads.
- **Pinned versions.** Every tool has its own releases, so you upgrade when you choose.
- **Kept current.** Every tool is re-tested against the latest Claude Code and Codex each month; see [compatibility](docs/compatibility.md).
- **MIT licensed.**

## Learn more

- [Getting started](docs/getting-started.md)
- [Rolling out to your organization](docs/rolling-out.md)
- [Security and privacy](docs/security.md)
- [Compatibility](docs/compatibility.md)
- [FAQ](docs/faq.md)

Guides on each goal, with the research and case studies behind them, are at [lucianoayres.com/tools](https://lucianoayres.com/tools/).

## License

[MIT](LICENSE) © Luciano Ayres
