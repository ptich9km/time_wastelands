#!/usr/bin/env bash
# Starts the normal game server (main game.db, default port 3000) and ensures
# the tester account has feature-named level-10 characters.
#
# Usage: ./start-test.sh [--no-browser] [--no-watch]
#
# Login:    tester
# Password: tester123
#
# Characters:
#   Тест-Арсенал      weapons, ammo, condition, weapon switching
#   Тест-Спецоружие   flare, throwables, smoke/fire, energy
#   Тест-Крафт        workbench, recipes, resources
#   Тест-Торговля     shop buy/sell, partial ammo packs, money
#   Тест-Броня        armor, durability, explosions, armor skill
#   Тест-Фракции      reputation, faction shops/quests (USA)
#
# Remove the test characters in-game, or delete those rows manually, to reset.
# The seed is idempotent and never deletes a character.

set -u
set -o pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
export SEED_TEST_CHARACTERS=1

printf '\n  Тестовый аккаунт: tester / tester123\n'
printf '  Персонажи: Арсенал, Спецоружие, Крафт, Торговля, Броня, Фракции\n'
printf '  Превью 22 уровня: preview / preview123 → Тест-Гранатомёты\n\n'

# Seed before the launcher: this also works when the main server is already
# running (SQLite WAL allows a second writer), so the user does not have to
# restart/stop the game just to get the test characters.
if [[ -x "$ROOT/.tools/node/bin/node" ]]; then
  GAME_DB="${GAME_DB:-$ROOT/game.db}" \
    "$ROOT/.tools/node/bin/node" "$ROOT/node_modules/tsx/dist/cli.mjs" \
    "$ROOT/server/scripts/seed-test-character.ts" || true
  GAME_DB="${GAME_DB:-$ROOT/game.db}" \
    "$ROOT/.tools/node/bin/node" "$ROOT/node_modules/tsx/dist/cli.mjs" \
    "$ROOT/server/scripts/seed-preview-character.ts" || true
fi

exec "$ROOT/start-game.sh" "$@"
