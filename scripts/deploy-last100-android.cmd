@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy-last100-android.ps1" %*
exit /b %ERRORLEVEL%
