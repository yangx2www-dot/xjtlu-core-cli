@echo off
setlocal DisableDelayedExpansion
set "LMC_NODE=%~dp0runtime\node.exe"
if not exist "%LMC_NODE%" set "LMC_NODE=node.exe"
if not exist "%~dp0dist\index.js" (
  echo CLI not built. Run npm.cmd ci and npm.cmd run build first. 1>&2
  exit /b 1
)
"%LMC_NODE%" "%~dp0dist\index.js" %*
exit /b %ERRORLEVEL%
