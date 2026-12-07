@echo off
setlocal
title Veyra Relay for Windows
cd /d "%~dp0"

echo.
echo   Veyra Relay for Windows
echo   -----------------------
echo   This sets up the Veyra Relay on this PC and starts it automatically
echo   whenever you sign in to Windows. No administrator rights are needed.
echo.

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo   Python 3 is required. Install it from https://www.python.org/downloads/windows/
  echo   and tick "Add python.exe to PATH", then run this file again.
  echo.
  pause
  exit /b 1
)

%PY% "%~dp0veyra_relay_windows.py" --install %*
set "RESULT=%ERRORLEVEL%"
echo.
if not "%RESULT%"=="0" (
  echo   Setup did not finish. Read the message above.
) else (
  echo   Done. Veyra Relay will start by itself each time you sign in.
)
echo.
pause
exit /b %RESULT%
