@echo off
rem Double-click this file to refresh the predictions and open the planner.
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo First run: setting up Python, this happens only once...
  py -3 -m venv .venv || goto nopython
  .venv\Scripts\python -m pip install --quiet --upgrade pip
  .venv\Scripts\python -m pip install --quiet -r requirements.txt || goto failed
)
.venv\Scripts\python -m fpl.run || goto failed
start "" web\index.html
exit /b 0
:nopython
echo.
echo Python was not found. Install it from https://www.python.org/downloads/windows/ and run this again.
if exist .venv rmdir /s /q .venv
pause
exit /b 1
:failed
echo.
echo Something went wrong. Copy the text above to Claude.
pause
exit /b 1
