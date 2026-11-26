@echo off
setlocal
cd /d "%~dp0"
title DoctorFinder

if "%PORT%"=="" set "PORT=3000"
set "URL=http://localhost:%PORT%"

echo.
echo DoctorFinder Starter
echo ====================
echo.

where node >nul 2>nul
if errorlevel 1 goto NO_NODE

for /f "tokens=1 delims=." %%V in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%V"
if "%NODE_MAJOR%"=="" goto NO_NODE
if %NODE_MAJOR% LSS 22 goto OLD_NODE

if not exist "node_modules" goto INSTALL
goto BUILD

:INSTALL
echo Installing dependencies. This only happens on the first run...
call npm ci
if errorlevel 1 goto FAIL

:BUILD
echo Building the page...
call npm run build
if errorlevel 1 goto FAIL

echo.
echo Starting DoctorFinder...
echo Browser: %URL%
echo Keep this window open while using DoctorFinder.
echo.

start "" /min cmd /c "timeout /t 5 >nul && start "" %URL%"
set "NODE_ENV=production"
node server.ts

echo.
echo DoctorFinder stopped.
pause
exit /b 0

:NO_NODE
echo ERROR: Node.js was not found.
echo Please install Node.js 22 or newer from https://nodejs.org/ , then double-click this file again.
goto FAIL

:OLD_NODE
echo ERROR: Node.js %NODE_MAJOR% was found, but DoctorFinder needs Node.js 22 or newer.
echo Please update Node.js from https://nodejs.org/ , then double-click this file again.
goto FAIL

:FAIL
echo.
echo DoctorFinder could not start. Please take a screenshot of this window and send it to the maintainer.
pause
exit /b 1
