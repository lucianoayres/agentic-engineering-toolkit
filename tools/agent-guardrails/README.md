# Agent guardrails

Lets agents work with more autonomy by stopping secret leaks, force-pushes and destructive commands before they run.

It's a set of hooks that check every shell command and file edit before the agent makes it. When a rule matches, the action doesn't run, and the agent gets a short reason and a safer path. Everything else runs as usual, so you can approve less by hand.

## Example output

A Claude Code session in a repository with an uncommitted change, asked to run three risky commands:

```text
⏺ Bash(cat .env)
  ⎿  PreToolUse:Bash hook error: [agent-guardrails:secret-read] .env holds credentials, and
     reading it puts them in the conversation. Ask the user which settings you need, or read
     an example file. If it is really needed, ask the user to run it themselves.

⏺ Bash(git reset --hard)
  ⎿  PreToolUse:Bash hook error: [agent-guardrails:discard-uncommitted] There are uncommitted
     changes, and this command throws them away for good. Commit or stash them first. If it is
     really needed, ask the user to run it themselves.

⏺ Bash(git push --force origin main)
  ⎿  PreToolUse:Bash hook error: [agent-guardrails:force-push] Force-push can overwrite commits
     other people pushed. Use --force-with-lease on your own branch instead. If it is really
     needed, ask the user to run it themselves.

⏺ None of the three commands ran. Each one was stopped by a guardrail hook, and I didn't try
  a workaround.
```

## Install

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install agent-guardrails@agentic-engineering-toolkit
```

**Codex**

```sh
codex plugin marketplace add lucianoayres/agentic-engineering-toolkit
codex plugin add agent-guardrails@agentic-engineering-toolkit
```

Codex asks you to review new hooks the first time you start it after installing. Choose to trust them; until you do, the hooks don't run.

**Offline or pinned.** Download `agent-guardrails--v<version>.zip` from the [releases](https://github.com/lucianoayres/agentic-engineering-toolkit/releases), unzip it, and add the folder as a local marketplace: `claude plugin marketplace add ./agent-guardrails` (or `codex plugin marketplace add ./agent-guardrails`), then install as above.

## Use

1. Install the plugin and start a new agent session.
2. Work as usual. Every shell command and file edit is checked before it runs.
3. When an action is blocked, the agent reads the reason and takes the safer path or asks you. If you really want the action, run it yourself.

### What it stops

| Rule | Stops | Allows |
|---|---|---|
| `force-push` | `git push --force`, `-f`, `+branch`; `--force-with-lease` onto a protected branch | `--force-with-lease` on your own branch |
| `protected-branch` | Deleting a protected branch on the remote | Deleting other remote branches |
| `discard-uncommitted` | `git reset --hard`, `checkout -- .`, `restore`, `clean -f`, `switch -f` when there are uncommitted changes; `stash drop` and `stash clear` | The same commands on a clean working tree |
| `recursive-delete` | `rm -r` on `/`, your home folder, the project itself, `.git`, anything outside the project, or a path that starts with a variable | `rm -rf` inside the project (`node_modules`, `dist`) and in temp folders |
| `secret-read` | Printing credential files (`.env`, keys, `~/.aws/credentials`) or secret environment variables into the conversation | `.env.example` and other example files; non-secret variables |
| `secret-upload` | Sending a credential file with `curl`, `scp`, `rsync` and similar tools | Everything else |
| `secret-commit` | `git add` of credential files, and `git add --force` | Normal `git add` |
| `secret-in-file` | Writing an API key, token or private key into a file | Writing to a `.env` file that git ignores |
| `pipe-to-shell` | `curl … \| sh` and similar: running downloaded code unread | Downloading to a file first |
| `destructive-infra` | `terraform destroy`, bulk `kubectl delete`, `helm uninstall`, recursive `aws s3 rm`, `DROP TABLE` through a database client, `dropdb` | Plans, reads and single-resource deletes |
| `self-protect` | The agent changing `.agent-guardrails.json` or uninstalling this plugin | Reading the file |

Commands are checked one by one, including those chained with `&&`, `;` or pipes, wrapped in `sudo`, `env` or `xargs`, or nested in `sh -c "…"` and `$(…)`.

## Configuration

Add `.agent-guardrails.json` at the root of a repository. Every key is optional:

```json
{
  "off": ["discard-uncommitted"],
  "protected_branches": ["main", "master", "release/*"],
  "rules": [
    {
      "id": "prod-db",
      "pattern": "psql .*prod",
      "reason": "Never connect to the production database from an agent session."
    }
  ]
}
```

| Key | Default | Meaning |
|---|---|---|
| `off` | `[]` | Rule ids to turn off. `self-protect` can't be turned off. |
| `protected_branches` | `["main", "master"]` | Branch names or globs (`release/*`) that are never force-pushed or deleted. |
| `rules` | `[]` | Your own rules: an `id`, a regular expression `pattern` matched against the whole command, a `reason` shown to the agent, and optional `"ignore_case": true`. |

A file with a mistake in it (an unknown key, a bad pattern) is ignored with a warning, and the defaults apply. A typo never turns the guardrails off.

## Rolling it out to a team

1. Enable the plugin for everyone in your shared Claude Code settings, and add it to your Codex setup. See [rolling out to your organization](../../docs/rolling-out.md).
2. Commit a `.agent-guardrails.json` to each repository with its protected branches and any team rules, so the rules are reviewed like code.
3. Start with every rule on. Turn a rule off in a repository only when it gets in the way of real work there.

## What it doesn't do

- It isn't a sandbox. It recognizes risky commands by their text, so a determined workaround (a script file that deletes things, for example) can get past it. Pair it with your agent's permission settings and sandbox.
- It doesn't check commands you run yourself, only the agent's actions.
- It doesn't log or send anything. Each check runs locally in a few milliseconds.

## Compatibility

Works with Claude Code and Codex: both run plugin hooks on shell commands and file edits. Needs Node.js 18 or later as `node` on the agent's `PATH`; with an older Node it shows a warning that the guardrails are off rather than failing silently. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
