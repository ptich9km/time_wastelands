#!/usr/bin/env bash
# Starts an isolated game instance for AI-assisted browser testing.
#
# The normal game DB is never touched: this launcher uses .tools/mcp-test.db
# and port 3100, which matches the Playwright MCP allowed origin in
# opencode.json. Test characters are seeded on startup by the server itself.
#
# Usage:
#   ./scripts/start-mcp-test.sh           keep the current test save
#   ./scripts/start-mcp-test.sh --reset   recreate the test save from scratch

set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
DB="$ROOT/.tools/mcp-test.db"
PORT=3100

if [[ "${1:-}" == "--reset" ]]; then
  rm -f -- "$DB" "$DB-shm" "$DB-wal"
  printf '  MCP test save removed: %s\n' "$DB"
elif [[ $# -gt 0 ]]; then
  printf 'Unknown argument: %s\n' "$1" >&2
  printf 'Usage: %s [--reset]\n' "$0" >&2
  exit 2
fi

printf '  MCP test server: http://localhost:%s\n' "$PORT"
printf '  Test save: %s\n' "$DB"
printf '  Login: tester / tester123\n\n'

export GAME_DB="$DB"
export PORT
export SEED_TEST_CHARACTERS=1
export MCP_TEST_API=1
exec "$ROOT/start-game.sh" --no-browser --no-watch
