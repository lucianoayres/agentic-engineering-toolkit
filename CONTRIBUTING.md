# Contributing

Thanks for helping make these tools better.

## Reporting a problem

If a tool doesn't work as its README says, open an issue with the **Something didn't work** form: the tool, its version, your agent and version, what you ran and what happened. For security problems, follow [SECURITY.md](SECURITY.md) instead.

## Fixing a tool

1. Fork the repository and create a branch.
2. Make the change in `tools/<tool>/`, with a test in its `tests/` folder that fails before your change and passes after.
3. Bump the tool's `version` in `tool.yaml` and add an entry to its `CHANGELOG.md`.
4. Run `npm run build` (regenerates the catalog and README tables) and `npm run verify`.
5. Open a pull request.

Requirements: Node.js 22.18 or later. `npm ci` installs the one development dependency.

## The rules every tool follows

CI checks all of these, so `npm run verify` tells you before a reviewer does:

- **One job.** `job:` in `tool.yaml` is one sentence, and the README opens with it.
- **Same README layout:** Example output, Install, Use, Configuration, Rolling it out to a team, What it doesn't do, Compatibility.
- **No telemetry, no runtime installs, no `eval`.** No network access unless `network:` explains why; tests run with the network blocked.
- **No secrets** anywhere in the repository.
- **Self-contained.** A tool never imports from another tool or from `scripts/`.
- **Size limits:** skills, agents and commands under 500 lines; a tool folder under 512 KB, not counting `demo/`.
- **Generated files are never edited by hand:** `catalog.json`, `.claude-plugin/marketplace.json`, each tool's `.claude-plugin/plugin.json`, the README's generated sections and `docs/compatibility.md`.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
