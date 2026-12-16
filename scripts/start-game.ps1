# Human-friendly launcher for the local game server on Windows.
# Double-click start-game.cmd in the repo root instead of calling this file directly.
#
# What it does:
#   1. finds a Node.js 22 runtime (portable copy in .tools\node, the npx cache, or the system install);
#   2. downloads Node.js 22 LTS into .tools\node if none is found;
#   3. installs npm dependencies when node_modules is missing or better-sqlite3 was built for another Node;
#   4. starts the dev server on http://localhost:3000 and opens the browser.
#
# Parameters:
#   -NoBrowser : do not open the browser
#   -NoWatch   : run without file watching (no restart on code changes)
#   -Lan       : listen on 0.0.0.0 for LAN clients

[CmdletBinding()]
param(
  [switch]$NoBrowser,
  [switch]$NoWatch,
  [switch]$Lan
)

$ErrorActionPreference = 'Stop'

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
try { & chcp.com 65001 | Out-Null } catch { }
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

$root = $PSScriptRoot
if (-not $root) { $root = Split-Path -Parent $MyInvocation.MyCommand.Path }
$root = Split-Path -Parent $root
Push-Location $root

$url = 'http://localhost:3000'
$port = 3000

function Write-Step($text) { Write-Host "  $text" -ForegroundColor Cyan }
function Write-Ok($text) { Write-Host "  $text" -ForegroundColor Green }
function Write-Warn($text) { Write-Host "  $text" -ForegroundColor Yellow }
function Fail($text) {
  Write-Host ''
  Write-Host "  ОШИБКА: $text" -ForegroundColor Red
  Write-Host ''
  exit 1
}

function Test-PortBusy([int]$p) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect('127.0.0.1', $p)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Get-NodeVersion([string]$exe) {
  try { return (& $exe -v 2>$null) } catch { return $null }
}

function Find-Node22 {
  $candidates = New-Object System.Collections.ArrayList

  $local = Join-Path $root '.tools\node\node.exe'
  [void]$candidates.Add($local)

  $cacheRoots = @(
    (Join-Path $env:LOCALAPPDATA 'npm-cache\_npx'),
    (Join-Path $env:APPDATA 'npm-cache\_npx')
  )
  foreach ($cache in $cacheRoots) {
    if (-not (Test-Path $cache)) { continue }
    Get-ChildItem -Path $cache -Directory -ErrorAction SilentlyContinue | ForEach-Object {
      $exe = Join-Path $_.FullName 'node_modules\node\bin\node.exe'
      if (Test-Path $exe) { [void]$candidates.Add($exe) }
    }
  }

  $system = Join-Path $env:ProgramFiles 'nodejs\node.exe'
  if (Test-Path $system) { [void]$candidates.Add($system) }

  foreach ($exe in $candidates) {
    if (-not (Test-Path $exe)) { continue }
    $version = Get-NodeVersion $exe
    if ($version -match '^v22\.') { return $exe }
  }
  return $null
}

function Install-Node22 {
  $target = Join-Path $root '.tools\node'
  $targetExe = Join-Path $target 'node.exe'
  if (Test-Path $targetExe) { return $targetExe }

  Write-Step 'Node.js 22 не найден. Скачиваю portable-версию (около 30 МБ)...'
  $dist = 'https://nodejs.org/dist/latest-v22.x'
  $sums = (Invoke-WebRequest -Uri "$dist/SHASUMS256.txt" -UseBasicParsing).Content
  $line = ($sums -split "`n" | Where-Object { $_ -match 'node-v[\d.]+-win-x64\.zip' } | Select-Object -First 1)
  if (-not $line) { Fail 'Не удалось получить список файлов Node.js с nodejs.org. Проверь интернет.' }
  $parts = $line.Trim() -split '\s+'
  $hash = $parts[0]
  $file = $parts[1]
  if (-not $file) { Fail 'Не удалось разобрать имя архива Node.js.' }

  $zip = Join-Path $env:TEMP $file
  $stage = Join-Path $env:TEMP 'pustosh_node_extract'
  if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
  try {
    Invoke-WebRequest -Uri "$dist/$file" -OutFile $zip -UseBasicParsing
  } catch {
    Fail 'Не удалось скачать Node.js. Скачай LTS 22 вручную с https://nodejs.org и распакуй в .tools\node.'
  }

  $actual = (Get-FileHash -Path $zip -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $hash.ToLower()) { Fail 'Скачанный архив Node.js не совпал по контрольной сумме.' }

  Write-Step 'Распаковываю...'
  Expand-Archive -Path $zip -DestinationPath $stage -Force
  $inner = Get-ChildItem -Path $stage -Directory | Select-Object -First 1
  if (-not $inner) { Fail 'Архив Node.js распаковался пустым.' }
  New-Item -ItemType Directory -Force -Path $target | Out-Null
  Copy-Item -Path (Join-Path $inner.FullName '*') -Destination $target -Recurse -Force
  Remove-Item $zip -Force -ErrorAction SilentlyContinue
  Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue

  if (-not (Test-Path $targetExe)) { Fail 'Node.js распакован, но node.exe не найден в .tools\node.' }
  return $targetExe
}

function Get-NpmCli {
  $candidates = @(
    (Join-Path $env:ProgramFiles 'nodejs\node_modules\npm\bin\npm-cli.js'),
    (Join-Path $env:APPDATA 'npm\node_modules\npm\bin\npm-cli.js')
  )
  foreach ($path in $candidates) {
    if (Test-Path $path) { return $path }
  }
  return $null
}

function Install-Dependencies([string]$nodeExe, [string]$npmCli) {
  if (-not $npmCli) {
    Fail 'npm не найден. Поставь Node.js 22 с https://nodejs.org (галочка npm) и запусти снова.'
  }
  Write-Step 'Первый запуск: устанавливаю зависимости (обычно 1-3 минуты)...'
  & $nodeExe $npmCli install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Fail 'npm install завершился с ошибкой. Прокрути окно вверх и посмотри сообщения.' }
}

Write-Host ''
Write-Host '  ---------------------------------------------' -ForegroundColor DarkGray
Write-Host '   ПУСТОШЬ: РЖАВЫЙ ПРЕДЕЛ - локальный сервер' -ForegroundColor White
Write-Host '  ---------------------------------------------' -ForegroundColor DarkGray
Write-Host ''

if (Test-PortBusy $port) {
  Write-Warn "Порт $port уже занят - похоже, игра уже запущена в другом окне."
  Write-Warn "Если это так, просто открой $url"
  Write-Warn 'Если это чужой процесс, закрой его и запусти этот файл снова.'
  if (-not $NoBrowser) { try { Start-Process $url } catch { } }
  exit 0
}

Write-Step 'Ищу Node.js 22...'
$nodeExe = Find-Node22
if ($nodeExe) {
  $version = Get-NodeVersion $nodeExe
  Write-Ok "Найден $version : $nodeExe"
} else {
  $nodeExe = Install-Node22
  Write-Ok "Установлен $((Get-NodeVersion $nodeExe)) в .tools\node"
}

# Keep a stable local copy so an npm cache cleanup cannot break the launcher.
$localNode = Join-Path $root '.tools\node\node.exe'
if ($nodeExe -ne $localNode -and -not (Test-Path $localNode)) {
  try {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $localNode) | Out-Null
    Copy-Item -Path $nodeExe -Destination $localNode -Force
    Write-Ok 'Сделал локальную копию Node.js в .tools\node'
    $nodeExe = $localNode
  } catch {
    Write-Warn 'Не удалось сохранить локальную копию Node.js, работаю с найденной.'
  }
}

$tsxCli = Join-Path $root 'node_modules\tsx\dist\cli.mjs'
$npmCli = Get-NpmCli
$needInstall = -not (Test-Path $tsxCli)

if (-not $needInstall) {
  & $nodeExe -e "require('better-sqlite3')" 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Warn 'Модуль базы данных собран под другую версию Node.js.'
    if ($npmCli) {
      Write-Step 'Пересобираю better-sqlite3...'
      & $nodeExe $npmCli rebuild better-sqlite3 --no-audit --no-fund
    }
    & $nodeExe -e "require('better-sqlite3')" 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { $needInstall = $true }
  }
}

if ($needInstall) { Install-Dependencies $nodeExe $npmCli }

if (-not (Test-Path $tsxCli)) { Fail 'Не найден node_modules\tsx. Удалить node_modules и запустить файл снова.' }

if ($Lan -and -not $env:HOST) {
  $env:HOST = '0.0.0.0'
}
if ($env:HOST -eq '0.0.0.0' -or $env:HOST -eq '::') {
  Write-Host ''
  Write-Host "  LAN-режим: сервер слушает $($env:HOST) (вход по IP этой машины; первый аккаунт — с localhost или через консоль)." -ForegroundColor Yellow
}

if (-not $NoBrowser) {
  Start-Job -ScriptBlock {
    param($target)
    $ready = $false
    for ($i = 0; $i -lt 120; $i++) {
      try {
        Invoke-WebRequest -Uri "$target/health" -UseBasicParsing -TimeoutSec 2 | Out-Null
        $ready = $true
        break
      } catch {
        Start-Sleep -Milliseconds 500
      }
    }
    if ($ready) { try { Start-Process $target } catch { } }
  } -ArgumentList $url | Out-Null
}

Write-Host ''
Write-Host "  Игра: $url" -ForegroundColor Green
Write-Host '  Браузер откроется сам, когда сервер будет готов.' -ForegroundColor DarkGray
Write-Host '  Остановить игру: закрой это окно или нажми Ctrl+C.' -ForegroundColor DarkGray
Write-Host '  Лог сервера ниже (сообщения вида {"level":30,...} - это норма).' -ForegroundColor DarkGray
Write-Host ''

$tsxArgs = @($tsxCli)
# Interactive admin console needs exit code 75 to reach this launcher; tsx
# watch swallows child exits, so only redirected/non-console runs use it.
if (-not $NoWatch -and ([Console]::IsInputRedirected -or $env:ADMIN_CONSOLE -eq '0')) {
  $tsxArgs += 'watch'
}
$tsxArgs += 'server\index.ts'

& $nodeExe @tsxArgs
$exitCode = $LASTEXITCODE
while ($exitCode -eq 75) {
  Write-Host '  Перезапуск по команде консоли...' -ForegroundColor DarkGray
  & $nodeExe @tsxArgs
  $exitCode = $LASTEXITCODE
}

Write-Host ''
if ($exitCode -ne 0 -and $exitCode -ne -1 -and $exitCode -ne 255 -and $exitCode -ne -1073741510 -and $exitCode -ne 3221225786) {
  Write-Host "  Сервер завершился с ошибкой (код $exitCode)." -ForegroundColor Red
  Write-Host '  Прокрути окно вверх и найди строку с "ОШИБКА" или стек вызовов.' -ForegroundColor Red
} else {
  Write-Ok 'Сервер остановлен.'
}

Pop-Location
exit $exitCode
