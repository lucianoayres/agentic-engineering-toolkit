# __NAME__

__JOB__

What this tool gives your team, in two or three sentences: the problem it removes, what it does about it, and what changes once it is installed. This paragraph is the short answer on the tool page, so keep it between forty and eighty words and write it for an engineering leader.

## Example output

```text
2 file(s) over 1000 lines:

- src/legacy/report.ts (2410 lines)
- src/api/handlers.ts (1188 lines)
```

## Install

Add a step to a GitHub Actions workflow, pinned to a release tag:

```yaml
- uses: actions/checkout@v4
- uses: lucianoayres/agentic-engineering-toolkit/tools/__SLUG__@__SLUG__--v0.1.0
  with:
    path: src
    max-lines: 1000
```

**Locally:** `node tools/__SLUG__/bin/check.mjs src --max-lines 1000` from a clone of this repository.

## Use

1. Add the step to the workflow that runs on pull requests.
2. Open a pull request.
3. The job fails and lists the files to split when any is over the limit; the list is also in the job summary.

## Configuration

| Input | Default | Meaning |
|---|---|---|
| `path` | `.` | Directory to check |
| `max-lines` | `1000` | Largest file allowed, in lines |

## Rolling it out to a team

Add it to a reusable workflow that every repository calls, so the rule is the same everywhere. See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It doesn't change files or comment on pull requests.
- It doesn't send anything outside the job.

## Compatibility

Runs in GitHub Actions on any runner with Node.js 20 or later (all GitHub-hosted runners). Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
