#!/usr/bin/env bash
# Re-exec under bash when started as `sh start-game.sh`: the launcher uses bash
# arrays and [[ ... ]], and some desktop environments invoke scripts with sh.
if [ -z "${BASH_VERSION:-}" ]; then
  exec bash "$0" "$@"
fi
# Human-friendly launcher for the local game server on Linux.
# Double-click start-game.desktop in the repo root (or run this file directly).
#
# What it does:
#   1. finds a Node.js 22 runtime (portable copy in .tools/node, the npx cache, or the system install);
#   2. downloads Node.js 22 LTS into .tools/node if none is found;
#   3. installs npm dependencies when node_modules is missing or better-sqlite3 was built for another Node;
#   4. starts the dev server on http://localhost:3000 and opens the browser.
#
# Parameters:
#   --no-browser : do not open the browser
#   --no-watch   : run without file watching (no restart on code changes)
#   --lan        : listen on 0.0.0.0 for LAN clients (accounts still required apart from localhost)

set -u
set -o pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
PORT="${PORT:-3000}"
URL="http://localhost:$PORT"
NO_BROWSER=0
NO_WATCH=0
LAN=0
BROWSER_PID=''

if [[ -t 1 ]]; then
  C_CYAN=$'\033[36m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  C_RED=$'\033[31m'
  C_GRAY=$'\033[90m'
  C_RESET=$'\033[0m'
else
  C_CYAN='' C_GREEN='' C_YELLOW='' C_RED='' C_GRAY='' C_RESET=''
fi

usage() {
  cat <<'EOF'
Запуск локального сервера Пустоши.

Использование: ./start-game.sh [--no-browser] [--no-watch] [--lan]

  --no-browser  не открывать браузер автоматически
  --no-watch    не следить за файлами (без авторестарта сервера)
  --lan         слушать 0.0.0.0 (заход по локальной сети; нужны аккаунты)
  -h, --help    показать эту справку
EOF
}

cleanup() {
  if [[ -n "$BROWSER_PID" ]]; then
    kill "$BROWSER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

step() { printf '  %s%s%s\n' "$C_CYAN" "$1" "$C_RESET"; }
ok() { printf '  %s%s%s\n' "$C_GREEN" "$1" "$C_RESET"; }
warn() { printf '  %s%s%s\n' "$C_YELLOW" "$1" "$C_RESET" >&2; }
fail() {
  printf '\n  %sОШИБКА: %s%s\n\n' "$C_RED" "$1" "$C_RESET" >&2
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-browser) NO_BROWSER=1; shift ;;
    --no-watch) NO_WATCH=1; shift ;;
    --lan) LAN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'Неизвестный параметр: %s\n\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

port_busy() {
  if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
    return 0
  fi
  if command -v ss >/dev/null 2>&1; then
    ss -H -ltn "sport = :$PORT" 2>/dev/null | grep -q .
    return $?
  fi
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$PORT" <<'PY' >/dev/null 2>&1
import socket, sys
s = socket.socket()
s.settimeout(0.2)
try:
    s.connect(("127.0.0.1", int(sys.argv[1])))
    sys.exit(0)
except Exception:
    sys.exit(1)
finally:
    s.close()
PY
    return $?
  fi
  return 1
}

node_version() {
  local exe="$1"
  [[ -x "$exe" ]] || return 1
  "$exe" -v 2>/dev/null
}

is_node22() {
  local version
  version="$(node_version "$1" 2>/dev/null)" || return 1
  [[ "$version" =~ ^v22\. ]]
}

NODE_CANDIDATES=()
add_candidate() {
  local existing
  [[ -n "$1" ]] || return 0
  for existing in "${NODE_CANDIDATES[@]:-}"; do
    [[ "$existing" == "$1" ]] && return 0
  done
  NODE_CANDIDATES+=("$1")
}

collect_node_candidates() {
  local exe nvm_dir
  add_candidate "$ROOT/.tools/node/bin/node"
  if command -v node >/dev/null 2>&1; then
    add_candidate "$(command -v node)"
  fi
  add_candidate /usr/bin/node
  add_candidate /usr/local/bin/node

  for nvm_dir in "${NVM_DIR:-$HOME/.nvm}/versions/node"/v22*/bin/node; do
    [[ -x "$nvm_dir" ]] && add_candidate "$nvm_dir"
  done
  for exe in "${XDG_CACHE_HOME:-$HOME/.cache}"/pustosh-node/bin/node; do
    [[ -x "$exe" ]] && add_candidate "$exe"
  done
  for exe in "$HOME"/.npm/_npx/*/node_modules/node/bin/node; do
    [[ -x "$exe" ]] && add_candidate "$exe"
  done
}

find_node22() {
  local exe
  for exe in "${NODE_CANDIDATES[@]:-}"; do
    if is_node22 "$exe"; then
      printf '%s\n' "$exe"
      return 0
    fi
  done
  return 1
}

detect_arch() {
  case "$(uname -m)" in
    x86_64|amd64) printf 'x64\n' ;;
    aarch64|arm64) printf 'arm64\n' ;;
    armv7l) printf 'armv7l\n' ;;
    ppc64le) printf 'ppc64le\n' ;;
    s390x) printf 's390x\n' ;;
    *) return 1 ;;
  esac
}

fetch_file() {
  local url="$1" output="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 2 --connect-timeout 10 "$url" -o "$output"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -O "$output" "$url"
  else
    return 1
  fi
}

install_node22() {
  local arch libc suffix dist archive expected inner target staging downloaded_node tmp cleanup_cmd
  command -v curl >/dev/null 2>&1 || command -v wget >/dev/null 2>&1 || \
    fail 'Не найден curl или wget. Установи его или скачай Node.js 22 вручную с https://nodejs.org.'
  command -v tar >/dev/null 2>&1 || fail 'Не найден tar. Установи его и запусти снова.'
  command -v sha256sum >/dev/null 2>&1 || fail 'Не найден sha256sum. Установи его и запусти снова.'

  arch="$(detect_arch)" || fail 'Не поддержана архитектура процессора. Скачай Node.js 22 вручную с https://nodejs.org.'
  libc=''
  if [[ -f /etc/alpine-release ]] || (command -v ldd >/dev/null 2>&1 && ldd --version 2>&1 | grep -qi musl); then
    libc='-musl'
  fi
  suffix="linux-$arch$libc.tar.xz"
  dist='https://nodejs.org/dist/latest-v22.x'

  tmp="$(mktemp -d "${TMPDIR:-/tmp}/pustosh-node.XXXXXX")" || fail 'Не удалось создать временную папку.'
  printf -v cleanup_cmd 'rm -rf -- %q' "$tmp"
  trap "$cleanup_cmd" EXIT
  step 'Node.js 22 не найден. Скачиваю portable-версию (около 30 МБ)...' >&2
  fetch_file "$dist/SHASUMS256.txt" "$tmp/SHASUMS256.txt" || \
    fail 'Не удалось получить список файлов Node.js с nodejs.org. Проверь интернет.'

  archive="$(awk -v pattern="$suffix" '$2 ~ pattern { print $2; exit }' "$tmp/SHASUMS256.txt")"
  [[ -n "$archive" ]] || fail "В списке nodejs.org нет сборки для $suffix."
  expected="$(awk -v name="$archive" '$2 == name { print $1; exit }' "$tmp/SHASUMS256.txt")"
  [[ -n "$expected" ]] || fail 'Не удалось разобрать контрольную сумму Node.js.'
  fetch_file "$dist/$archive" "$tmp/$archive" || \
    fail 'Не удалось скачать Node.js. Скачай LTS 22 вручную и распакуй в .tools/node.'

  printf '%s  %s\n' "$expected" "$archive" > "$tmp/checksum.txt"
  (cd "$tmp" && sha256sum -c checksum.txt >/dev/null 2>&1) || \
    fail 'Скачанный архив Node.js не совпал по контрольной сумме.'

  step 'Распаковываю...' >&2
  tar -xJf "$tmp/$archive" -C "$tmp" || fail 'Не удалось распаковать архив Node.js.'
  inner="$(find "$tmp" -maxdepth 1 -type d -name 'node-v22.*-linux-*' | head -n 1)"
  [[ -n "$inner" && -x "$inner/bin/node" ]] || fail 'Архив Node.js распакован, но bin/node не найден.'

  target="$ROOT/.tools/node"
  staging="$ROOT/.tools/node.new.$$"
  mkdir -p -- "$(dirname -- "$staging")" || fail 'Не удалось создать папку .tools.'
  rm -rf -- "$staging"
  cp -a -- "$inner" "$staging" || fail 'Не удалось подготовить Node.js в .tools/node.'
  downloaded_node="$staging/bin/node"
  if ! is_node22 "$downloaded_node"; then
    rm -rf -- "$staging"
    fail 'Распакованный Node.js не прошел проверку версии.'
  fi
  rm -rf -- "$target"
  mv -- "$staging" "$target" || fail 'Не удалось переместить Node.js в .tools/node.'
  printf '%s\n' "$target/bin/node"
}

make_local_copy() {
  local node_exe="$1" target_dir="$ROOT/.tools/node/bin" local_node
  if [[ "$node_exe" == "$ROOT/.tools/node/bin/node" ]]; then
    printf '%s\n' "$node_exe"
    return 0
  fi
  mkdir -p -- "$target_dir" || return 0
  local_node="$target_dir/node"
  if cp -L -- "$node_exe" "$local_node" 2>/dev/null && is_node22 "$local_node"; then
    ok 'Сделал локальную копию Node.js в .tools/node' >&2
    printf '%s\n' "$local_node"
  else
    rm -f -- "$local_node"
    printf '%s\n' "$node_exe"
  fi
}

NPM_CANDIDATES=()
add_npm_candidate() {
  local existing
  [[ -n "$1" ]] || return 0
  for existing in "${NPM_CANDIDATES[@]:-}"; do
    [[ "$existing" == "$1" ]] && return 0
  done
  NPM_CANDIDATES+=("$1")
}

find_npm_cli() {
  local node_exe="$1" node_dir npm_root cli
  node_dir="$(cd -- "$(dirname -- "$node_exe")" && pwd -P)"
  add_npm_candidate "$ROOT/.tools/node/lib/node_modules/npm/bin/npm-cli.js"
  add_npm_candidate "$node_dir/../lib/node_modules/npm/bin/npm-cli.js"
  add_npm_candidate /usr/lib/node_modules/npm/bin/npm-cli.js
  add_npm_candidate /usr/local/lib/node_modules/npm/bin/npm-cli.js
  add_npm_candidate "$HOME/.npm-global/lib/node_modules/npm/bin/npm-cli.js"
  if command -v npm >/dev/null 2>&1; then
    npm_root="$(npm root -g 2>/dev/null)" || npm_root=''
    [[ -n "$npm_root" ]] && add_npm_candidate "$npm_root/npm/bin/npm-cli.js"
  fi
  for cli in "$HOME"/.npm/_npx/*/node_modules/npm/bin/npm-cli.js; do
    [[ -f "$cli" ]] && add_npm_candidate "$cli"
  done
  for cli in "${NPM_CANDIDATES[@]:-}"; do
    if [[ -f "$cli" ]]; then
      printf '%s\n' "$cli"
      return 0
    fi
  done
  return 1
}

sqlite_works() {
  (cd "$ROOT" && "$1" -e "const D = require('better-sqlite3'); new D(':memory:').close()" >/dev/null 2>&1)
}

run_npm() {
  local node_exe="$1" npm_cli="$2" node_dir
  shift 2
  node_dir="$(cd -- "$(dirname -- "$node_exe")" && pwd -P)"
  (cd "$ROOT" && PATH="$node_dir:$PATH" "$node_exe" "$npm_cli" "$@")
}

install_dependencies() {
  local node_exe="$1" npm_cli="$2"
  [[ -n "$npm_cli" ]] || fail 'npm не найден. Установи Node.js 22 с https://nodejs.org (вместе с npm) и запусти снова.'
  step 'Первый запуск: устанавливаю зависимости (обычно 1-3 минуты)...'
  run_npm "$node_exe" "$npm_cli" install --no-audit --no-fund || \
    fail 'npm install завершился с ошибкой. Прокрути экран вверх и посмотри сообщения.'
}

wait_for_server() {
  local i
  for ((i = 0; i < 120; i++)); do
    port_busy && return 0
    sleep 0.5
  done
  return 1
}

open_browser_when_ready() {
  wait_for_server || return 0
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || \
      warn "Не удалось открыть браузер. Открой $URL вручную."
  else
    warn "Не найден xdg-open. Открой $URL вручную."
  fi
}

printf '\n'
printf '%s  ---------------------------------------------%s\n' "$C_GRAY" "$C_RESET"
printf '   ПУСТОШЬ: РЖАВЫЙ ПРЕДЕЛ - локальный сервер\n'
printf '%s  ---------------------------------------------%s\n' "$C_GRAY" "$C_RESET"
printf '\n'

cd "$ROOT" || fail "Не удалось перейти в папку проекта: $ROOT"

if port_busy; then
  warn "Порт $PORT уже занят - похоже, игра уже запущена в другом окне."
  warn "Если это так, просто открой $URL"
  warn 'Если это чужой процесс, закрой его и запусти этот файл снова.'
  if [[ "$NO_BROWSER" -eq 0 ]] && command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
  exit 0
fi

step 'Ищу Node.js 22...'
collect_node_candidates
node_exe="$(find_node22 || true)"
if [[ -n "$node_exe" ]]; then
  ok "Найден $(node_version "$node_exe") : $node_exe"
else
  node_exe="$(install_node22)" || exit $?
  ok "Установлен $(node_version "$node_exe") в .tools/node"
fi

node_exe="$(make_local_copy "$node_exe")"
npm_cli=''
tsx_cli="$ROOT/node_modules/tsx/dist/cli.mjs"
need_install=0

[[ -f "$tsx_cli" ]] || need_install=1
if [[ "$need_install" -eq 0 ]] && ! sqlite_works "$node_exe"; then
  warn 'Модуль базы данных собран под другую версию Node.js.'
  npm_cli="$(find_npm_cli "$node_exe" || true)"
  if [[ -n "$npm_cli" ]]; then
    step 'Пересобираю better-sqlite3...'
    run_npm "$node_exe" "$npm_cli" rebuild better-sqlite3 --no-audit --no-fund || true
  fi
  if sqlite_works "$node_exe"; then
    ok 'better-sqlite3 пересобран.'
  else
    need_install=1
  fi
fi

if [[ "$need_install" -eq 1 ]]; then
  [[ -n "$npm_cli" ]] || npm_cli="$(find_npm_cli "$node_exe" || true)"
  install_dependencies "$node_exe" "$npm_cli"
fi

[[ -f "$tsx_cli" ]] || fail 'Не найден node_modules/tsx. Удали node_modules и запусти файл снова.'

if [[ "$NO_BROWSER" -eq 0 ]]; then
  open_browser_when_ready &
  BROWSER_PID=$!
fi

if [[ "$LAN" -eq 1 && -z "${HOST:-}" ]]; then
  export HOST=0.0.0.0
fi
if [[ "${HOST:-127.0.0.1}" == "0.0.0.0" || "${HOST:-}" == "::" ]]; then
  printf '\n'
  printf '%s  LAN-режим: сервер слушает %s (вход по IP этой машины; первый аккаунт — с localhost или через консоль).%s\n' "$C_YELLOW" "${HOST:-0.0.0.0}" "$C_RESET"
fi

printf '\n'
printf '%s  Игра: %s%s\n' "$C_GREEN" "$URL" "$C_RESET"
if [[ "$NO_BROWSER" -eq 0 ]]; then
  printf '%s  Браузер откроется сам, когда сервер будет готов.%s\n' "$C_GRAY" "$C_RESET"
fi
printf '%s  Остановить игру: закрой это окно или нажми Ctrl+C.%s\n' "$C_GRAY" "$C_RESET"
printf '%s  Лог сервера ниже (сообщения вида {"level":30,...} - это норма).%s\n' "$C_GRAY" "$C_RESET"
printf '\n'

tsx_args=("$tsx_cli")
# The admin console needs the child's exit code 75 to reach this loop. `tsx
# watch` keeps running after the child exits, so an interactive session runs
# without the watcher; non-interactive runs keep it.
if [[ "$NO_WATCH" -eq 1 ]]; then
  use_watch=0
elif [[ -t 0 && "${ADMIN_CONSOLE:-1}" != "0" ]]; then
  use_watch=0
else
  use_watch=1
fi
if [[ "$use_watch" -eq 0 ]]; then
  :
else
  tsx_args+=(watch)
fi
tsx_args+=(server/index.ts)

while :; do
  "$node_exe" "${tsx_args[@]}"
  exit_code=$?

  # 75 is the admin-console restart request; every other code is a real stop.
  if [[ "$exit_code" -eq 75 ]]; then
    printf '\n  %sПерезапуск по команде консоли...%s\n' "$C_GRAY" "$C_RESET"
    continue
  fi
  break
done

printf '\n'
if [[ "$exit_code" -ne 0 ]]; then
  printf '  %sСервер завершился с ошибкой, код %s.%s\n' "$C_RED" "$exit_code" "$C_RESET"
  printf '  %sПрокрути экран вверх и найди строку с ОШИБКОЙ или стек вызовов.%s\n' "$C_RED" "$C_RESET"
else
  ok 'Сервер остановлен.'
fi

exit "$exit_code"
