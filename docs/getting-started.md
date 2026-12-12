# Getting started

Your first tool, in about five minutes.

## 1. Add the marketplace

The repository is a plugin marketplace for both Claude Code and Codex. Add it once:

```sh
# Claude Code
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit

# Codex
codex plugin marketplace add lucianoayres/agentic-engineering-toolkit
```

## 2. Pick a tool

Start with the tools under [Start here](../README.md#start-here), or browse [Tools by goal](../README.md#tools-by-goal). Each tool's README opens with what it does and an example of what you get.

To list what's available from your terminal:

```sh
codex plugin list            # Codex
claude                       # Claude Code: then type /plugin to browse
```

## 3. Install it

```sh
# Claude Code
claude plugin install <tool>@agentic-engineering-toolkit

# Codex
codex plugin add <tool>@agentic-engineering-toolkit
```

Start a new agent session afterwards so it loads the tool.

## 4. Use it

Follow the three steps in the tool's **Use** section. Skills and subagents run when you ask for them by name or describe the job; hooks work in the background; MCP servers add tools the agent can call.

## Updating and removing

```sh
claude plugin update <tool>@agentic-engineering-toolkit      # Claude Code
codex plugin marketplace upgrade                             # Codex: refresh, then re-add the plugin

claude plugin uninstall <tool>@agentic-engineering-toolkit
codex plugin remove <tool>@agentic-engineering-toolkit
```

## Next

- [Rolling out to your organization](rolling-out.md)
- [Security and privacy](security.md)
