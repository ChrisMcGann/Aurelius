@echo off
setlocal
cd /d "%~dp0"
set "AURELIUS_NODE=node.exe"
where node.exe >nul 2>nul
if errorlevel 1 (
  if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" (
    set "AURELIUS_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
  ) else (
    echo Aurelius requires Node.js 22 or later on PATH.
    pause
    exit /b 1
  )
)
"%AURELIUS_NODE%" tools\serve.js --open
if errorlevel 1 pause
