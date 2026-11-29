@echo off
setlocal
cd /d "%~dp0"
if exist "release\Robot-Studio-0.3.0-Windows.exe" (
  start "" "release\Robot-Studio-0.3.0-Windows.exe"
  exit /b
)
if exist "node_modules\electron\dist\electron.exe" if exist "dist\index.html" (
  start "" "node_modules\electron\dist\electron.exe" .
  exit /b
)
set "PATH=%LOCALAPPDATA%\RobotPlatform\tools\node-v22.16.0-win-x64;%PATH%"
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 22, then run npm ci and npm start.
  pause
  exit /b 1
)
call npm.cmd ci
if errorlevel 1 goto failed
call npm.cmd start
if errorlevel 1 goto failed
exit /b
:failed
pause
exit /b 1
