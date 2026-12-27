@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  echo Python 3 is required. Install it from https://www.python.org/downloads/
  pause
  exit /b 1
)
py -m pip install -r requirements.txt
if errorlevel 1 pause & exit /b 1
py main.py
