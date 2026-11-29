@echo off
setlocal
chcp 65001 >nul
title Pustosh - Rusty Predel (local server)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-game.ps1" %*
set CODE=%ERRORLEVEL%
echo.
if not "%CODE%"=="0" (
  echo Something went wrong. The messages above explain what.
) else (
  echo Server stopped.
)
echo Press any key to close this window.
pause >nul
endlocal
exit /b %CODE%
