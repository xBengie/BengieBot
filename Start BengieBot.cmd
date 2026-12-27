@echo off
setlocal
cd /d "%~dp0"
title BengieBot
where node.exe >nul 2>nul || goto :missing
where npm.cmd >nul 2>nul || goto :missing
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>24||(a===24&&b>=13)?0:1)" || goto :missing
node scripts/launch.js --check
if not errorlevel 1 exit /b 0
if not exist "node_modules\.bin\vite.cmd" goto :install
if not exist "node_modules\fflate\package.json" goto :install
goto :start

:install
echo Benodigde pakketten installeren...
call npm.cmd ci --include=dev --no-audit --no-fund || goto :failed

:start
(
  if exist "updates\BengieBot.zip" (
    echo Klaargezette update toepassen...
    node scripts/update.js --apply || goto :failed
    if exist "updates\BengieBot.zip" goto :failed
    call npm.cmd ci --include=dev --no-audit --no-fund || goto :failed
  )
  if not exist "dist\index.html" (
    echo Dashboard voorbereiden...
    call npm.cmd run build || goto :failed
  )
  node scripts/launch.js || goto :failed
  exit /b 0
)

:missing
echo Installeer Node.js 24.13 of hoger met npm via https://nodejs.org/
pause
exit /b 1

:failed
echo BengieBot kon niet starten. Bekijk de melding hierboven.
pause
exit /b 1
