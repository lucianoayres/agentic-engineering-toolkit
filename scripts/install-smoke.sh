#!/usr/bin/env bash
# Installs every plugin in this checkout's marketplace with Claude Code and Codex,
# each in a throwaway config home, so it never touches your own setup.
#   bash scripts/install-smoke.sh [repo-root]
set -euo pipefail
ROOT="$(cd "${1:-.}" && pwd)"
MARKET=agentic-engineering-toolkit
TMP="$(mktemp -d "${HOME}/.cache/toolkit-smoke.XXXXXX" 2>/dev/null || mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mapfile -t PLUGINS < <(node -e 'const m=require(process.argv[1]);for(const p of m.plugins)console.log(p.name)' "$ROOT/.claude-plugin/marketplace.json")
mapfile -t CODEX < <(node -e 'const c=require(process.argv[1]);for(const t of [...c.tools,...(c.listings??[])])if(t.install&&t.agents.includes("codex"))console.log(t.slug)' "$ROOT/catalog.json")
fail=0

if command -v claude >/dev/null; then
  claude plugin validate "$ROOT" >/dev/null || { echo "✗ claude plugin validate failed"; fail=1; }
  export CLAUDE_CONFIG_DIR="$TMP/claude"; mkdir -p "$CLAUDE_CONFIG_DIR"
  claude plugin marketplace add "$ROOT" >/dev/null
  for p in "${PLUGINS[@]}"; do
    if claude plugin install "$p@$MARKET" >/dev/null 2>&1 \
      && claude plugin details "$p@$MARKET" 2>/dev/null | grep -qE '^  (Skills|Agents|Hooks|MCP servers|Commands) \([1-9]'; then
      echo "✓ claude-code  $p"
    else
      echo "✗ claude-code  $p (not installed, or no components loaded)"; fail=1
    fi
  done
  unset CLAUDE_CONFIG_DIR
else
  echo "! claude not found; skipped"; [ "${CI:-}" = true ] && fail=1
fi

if command -v codex >/dev/null; then
  export CODEX_HOME="$TMP/codex"; mkdir -p "$CODEX_HOME"
  codex plugin marketplace add "$ROOT" >/dev/null 2>&1
  for p in "${CODEX[@]}"; do
    if codex plugin add "$p@$MARKET" >/dev/null 2>&1; then echo "✓ codex        $p"; else echo "✗ codex        $p"; fail=1; fi
  done
  unset CODEX_HOME
else
  echo "! codex not found; skipped"; [ "${CI:-}" = true ] && fail=1
fi

[ ${#PLUGINS[@]} -eq 0 ] && echo "No plugins in the marketplace yet."
exit $fail
