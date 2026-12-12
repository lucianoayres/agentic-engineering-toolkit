# Rolling out to your organization

A tool helps most when every team runs the same version with the same settings. This page covers how to get there.

## Share the setup through the repository (Claude Code)

Commit a `.claude/settings.json` to each repository so everyone who opens it is offered the marketplace and the tools your team agreed on:

```json
{
  "extraKnownMarketplaces": {
    "agentic-engineering-toolkit": {
      "source": { "source": "github", "repo": "lucianoayres/agentic-engineering-toolkit" }
    }
  },
  "enabledPlugins": {
    "agent-guardrails@agentic-engineering-toolkit": true
  }
}
```

For every repository at once, put the same keys in your organization's managed settings for Claude Code.

## Codex

Have each engineer add the marketplace once (`codex plugin marketplace add lucianoayres/agentic-engineering-toolkit`) and install the agreed tools, or script it in your developer setup. `--ref <tag>` pins the marketplace to a release.

## Pin versions

Every tool has its own releases, tagged `<tool>--v<version>` (for example `agent-guardrails--v1.3.0`), each with a zip of the tool. To control upgrades:

- Mirror the release zips you approved in an internal location, unzip one, and add the folder as a local marketplace: `claude plugin marketplace add ./agent-guardrails` or `codex plugin marketplace add ./agent-guardrails`. Then install as usual.
- For CI actions, always reference a release tag, never `main`.

Each tool's `CHANGELOG.md` says what changed in every version.

## Behind a locked-down network

Nothing needs network access at runtime. Download the release zips on a machine that can reach GitHub, move them inside, and install from the local folder as above.

## Run the same checks in CI

Tools with a CI action enforce in pull requests what their hooks enforce on laptops, so the rule holds even for changes made without an agent. Put the step in a reusable workflow that every repository calls.

## Measure the effect

Pick one goal, roll out its tools to a few teams first, and compare with the rest after a few weeks. The tools under **Show the impact** read your git history to help.
