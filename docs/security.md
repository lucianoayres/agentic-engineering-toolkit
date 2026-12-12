# Security and privacy

These tools run inside your coding agents and your CI. This page says what they may and may not do, how that is enforced, and how to check it yourself.

## The rules every tool follows

| Rule | How it's enforced |
|---|---|
| No telemetry or analytics | Static scan in CI on every change |
| No network access, unless the tool's job needs it | `network:` in `tool.yaml` is `none` or explains why; CI scans the code for network calls and runs every tool's tests with the network blocked |
| No code downloaded or installed at runtime | Static scan: no `npm install`, `pip install`, `npx --yes`, `curl … \| sh`, `eval` or `new Function` |
| No secrets in the repository | Secret scan in CI |
| Declares what it reads | `reads:` in `tool.yaml`, shown on its page |
| No runtime dependencies to install | Tools use only the runtime listed in `requires:` (usually Node.js) |
| Self-contained | Each tool is one folder; nothing is shared between tools |

A line that only looks like a network call (for example, a rule that detects `curl` in a command) must carry a `toolkit-scan: allow` comment with the reason, and is reviewed.

## How to audit a tool

1. Read `tools/<tool>/tool.yaml`: `reads`, `network` and `requires`.
2. Read the folder. Skills, agents and commands are Markdown instructions to the agent; hooks, servers and scripts are short Node.js files with no dependencies.
3. Check the release you install matches the source: each release zip is built in CI from the tagged commit, and contains the tool folder plus a one-plugin marketplace file.
4. Run its tests: `node scripts/test-tools.ts <tool>` from a clone (Node.js 22.18 or later).

## What the agent can do with a tool

Tools run with your agent's permissions. A skill or subagent gives the agent instructions; it can only do what your agent's permission settings allow. Hooks and MCP servers run as local processes under your user. Review a tool before enabling it organization-wide, as you would any developer tool.

## Reporting a problem

See [SECURITY.md](../SECURITY.md).
