# Architecture fit

Finds the business facts a change request leaves out, asks only those that matter, and recommends the simplest solution.

When you ask an AI coding agent for a change, it has to guess whatever you didn't say about the business, and a wrong guess can mean building the wrong thing. Architecture fit is a skill, a set of instructions your agent follows, that makes it check those guesses with you before it writes code.

## Example output

When you ask for a change, the skill has your agent:

1. **Read your code** to see what the change affects.
2. **Find what your request leaves out,** and keep only what would change the solution.
3. **Ask you about it,** three questions at most.
4. **Compare the options** and recommend the simplest one that works. You decide.
5. **Build it,** then write a short note for the pull request that explains the choice.

If nothing important is missing, it stays out of the way.

For example, "Let users delete their account" sounds like a clear request. In a small online shop, the agent found that simply deleting the user would break the sales report and the product reviews. Before writing any code, it asked (shortened):

```text
1. After deletion, does support still need the customer's name and email for refunds or
   legal/tax records? If so, I'd keep a copy on the orders for a set period [...]
2. Should their reviews stay, shown as "Deleted user", or be removed? [...]
3. Should deletion be immediate, or have a grace period to change their mind? A grace period
   needs a pending state, a way to cancel and a scheduled job.
```

Each answer leads to a different solution. Without the questions, the agent would have had to guess.

## Install

**Claude Code**

```sh
claude plugin marketplace add lucianoayres/agentic-engineering-toolkit
claude plugin install architecture-fit@agentic-engineering-toolkit
```

**Codex**

```sh
codex plugin marketplace add lucianoayres/agentic-engineering-toolkit
codex plugin add architecture-fit@agentic-engineering-toolkit
```

**Offline or pinned.** Download `architecture-fit--v<version>.zip` from the [releases](https://github.com/lucianoayres/agentic-engineering-toolkit/releases), unzip it, and add the folder as a local marketplace: `claude plugin marketplace add ./architecture-fit` (or `codex plugin marketplace add ./architecture-fit`), then install as above.

## Use

Open your agent in your own project and ask for a change as you normally would. The agent picks the skill up by itself when the request leaves out something that could change the solution.

Some requests to adapt to your project:

- **A new feature:** "Let users delete their account."
- **A new provider or integration:** "Add a second payment provider to checkout."
- **An open question:** "We need to send order updates to our partners. How should we approach this?"
- **A plan or a branch:** "Use architecture-fit to review this branch. Is it more than we need?"

Then:

1. Answer its questions. If you don't know, say so, and it suggests the option that is easiest to undo. Say "just build it" to skip them.
2. Agree with the recommendation or overrule it, then let the agent build.
3. Paste the decision note into the pull request.

To call it directly, type `/architecture-fit` in Claude Code, followed by your request. In Codex, or any time you prefer plain words, ask for it by name: "Use architecture-fit on this ticket."

## Configuration

None. To make the automatic pickup more dependable, add this to your project's `AGENTS.md` or `CLAUDE.md`:

```markdown
Before planning, implementing or reviewing a change in what the software does or how it is
structured, ask: "What am I assuming about the business need, and would a different answer change
the solution?" If so, or if you're unsure, use the `architecture-fit` skill. Also use it when
you're about to add a layer, interface, service or dependency the request didn't ask for. Skip it
for visual or copy edits, and for fixes where the expected behavior is already clear.
```

## Rolling it out to a team

1. Start with one team and the tickets that usually come back with "that's not what we meant".
2. Add the lines above to that team's repositories.
3. Ask for the decision note in pull requests that change stored data, public interfaces or the boundaries between systems.

See [rolling out to your organization](../../docs/rolling-out.md).

## What it doesn't do

- It doesn't know your business. It finds the questions; people have to answer them.
- It doesn't guarantee that the agent notices every assumption, or picks the skill up every time.
- It doesn't replace architecture review for changes that are expensive to reverse.
- It doesn't judge visual design.
- It doesn't send anything anywhere.

## Compatibility

Works with Claude Code and Codex. Last verified dates are in [compatibility](../../docs/compatibility.md); changes are in the [changelog](CHANGELOG.md).
