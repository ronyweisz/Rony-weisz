@echo off
title GaitLab
cd /d "%~dp0"
if not exist "%~dp0start-windows.ps1" goto zip
if not exist "%~dp0js\app.js" goto zip
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-windows.ps1"
if errorlevel 1 pause
exit /b
:zip
echo Extract the whole ZIP first: right-click GaitLab.zip, Extract All. Then run this file from the extracted folder.
pause
