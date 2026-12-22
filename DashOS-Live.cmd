@echo off
chcp 65001 >nul
title DashOS live
where git >nul 2>nul || (echo Git fehlt. Bitte installieren: https://git-scm.com/downloads & pause & exit /b 1)
where node >nul 2>nul || (echo Node.js fehlt. Bitte die LTS-Version installieren: https://nodejs.org & pause & exit /b 1)
set "ORDNER=%LOCALAPPDATA%\DashOS-Live"
if not exist "%ORDNER%\.git" (
  echo Lade DashOS herunter ...
  git clone https://github.com/Odin-App-Development/DashOS.git "%ORDNER%" || (pause & exit /b 1)
)
cd /d "%ORDNER%" || (pause & exit /b 1)
git pull --ff-only -q
if not exist "node_modules\electron\dist\electron.exe" (
  echo Richte alles ein. Das dauert beim ersten Mal ein paar Minuten ...
  call npm install --no-audit --no-fund || (pause & exit /b 1)
)
node live.js
pause
