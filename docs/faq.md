# FAQ

## Which agents do the tools work with?

Claude Code and Codex. Each tool's README and [compatibility](compatibility.md) say which agents it supports; some formats, such as plugin subagents, exist only in Claude Code. CI actions work in any GitHub Actions workflow.

## Do I need an API key?

No. Tools use the agent you already run and its login. Nothing in this repository asks for a key.

## Does anything leave my machine?

No. Tools have no telemetry and no network access unless a tool's job needs it, in which case its README and `tool.yaml` say why. See [security and privacy](security.md).

## How do I install a tool without the marketplace?

Download its release zip, unzip it and add the folder as a local marketplace. See [rolling out](rolling-out.md#pin-versions).

## How do I pin a version?

Use the release zips, or `--ref <tag>` with Codex. Release tags look like `agent-guardrails--v1.3.0`.

## How often are tools updated?

New tools and improvements ship regularly, and every tool is re-tested against the latest Claude Code and Codex each month. Each tool's `CHANGELOG.md` lists its changes.

## What happens when a tool becomes unnecessary?

If an agent gains the same feature natively, or a newer tool does the job better, the tool is marked superseded and points to the replacement. It stays in the repository and keeps installing at its last version, so nothing you depend on disappears.

## Can I change a tool for my team?

Yes. Everything is MIT licensed. Fork the repository, or copy a tool's folder into your own marketplace.

## Something didn't work. Where do I report it?

Open an issue with the **Something didn't work** form. Security problems go through [SECURITY.md](../SECURITY.md).
