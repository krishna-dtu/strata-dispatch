@echo off
setlocal
cd /d "%~dp0"
title Strata Dispatch
if exist "build\strata.exe" if exist "build\.setup-ok" goto run
echo Preparing Strata Dispatch. The first build may take a few minutes.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Setup.ps1" -InstallTools
if errorlevel 1 goto failed
:run
echo Launching the local dashboard. Keep this window open. Press Ctrl+C to stop.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Run.ps1"
if errorlevel 1 goto failed
exit /b 0
:failed
echo.
echo Strata Dispatch could not start. Check the message above and see README.md.
pause
exit /b 1
