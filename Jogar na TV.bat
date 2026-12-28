@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File tv.ps1
if errorlevel 1 pause
