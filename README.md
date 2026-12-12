# Agentic Engineering Toolkit

Open-source agent tools to level up your engineering organization.

<!-- generated:badges -->
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![CI](https://github.com/lucianoayres/agentic-engineering-toolkit/actions/workflows/ci.yml/badge.svg)](https://github.com/lucianoayres/agentic-engineering-toolkit/actions/workflows/ci.yml) [![Tools](https://img.shields.io/badge/tools-0-informational.svg)](#tools-by-goal) ![Works with Claude Code and Codex](https://img.shields.io/badge/works%20with-Claude%20Code%20%7C%20Codex-555.svg)
<!-- /generated:badges -->

Each tool does one job for coding agents like Claude Code and Codex: skills, hooks, subagents, local MCP servers, eval kits and CI actions. Every tool installs with one command, runs on your machine or in your own CI, and gives you a first result in minutes.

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
_The first tools are being prepared. Watch the repo to hear when they ship._
<!-- /generated:start-here -->

## Tools by goal

<!-- generated:catalog -->
_No tools yet._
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
